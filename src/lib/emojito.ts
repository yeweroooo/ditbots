export const NOTO_ANIMATION_API_URL =
   'https://googlefonts.github.io/noto-emoji-animation/data/api.json'
export const NOTO_ASSET_BASE_URL = 'https://fonts.gstatic.com/s/e/notoemoji/latest/'
const INDEX_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const MAX_STICKER_BYTES = 5 * 1024 * 1024
const REQUEST_TIMEOUT_MS = 15_000
const CODEPOINT_KEY_RE = /^[0-9a-f]+(?:_[0-9a-f]+)*$/
const DEFAULT_USER_AGENT =
   'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

export interface NotoEmojiEntry {
   codepoint: string
   name?: string
   categories?: readonly string[]
   tags?: readonly string[]
}

export interface NotoEmojiAnimationResult {
   url: string
   codepoint: string
   buffer: Buffer
}

let cachedIndex: Map<string, NotoEmojiEntry> | null = null
let cacheExpiresAt = 0
let pendingLoad: Promise<Map<string, NotoEmojiEntry>> | null = null

export function clearNotoAnimationCache(): void {
   cachedIndex = null
   cacheExpiresAt = 0
   pendingLoad = null
}

export function toNotoCodepointKey(emoji: string): string {
   const chars = [...emoji.trim()]
   if (!chars.length) return ''
   return chars
      .map((char) => {
         const cp = char.codePointAt(0)
         return cp === undefined ? '' : cp.toString(16).toLowerCase()
      })
      .filter(Boolean)
      .join('_')
}

function stripFe0fFromCodepoint(codepoint: string): string {
   return codepoint
      .split('_')
      .filter((part) => part && part !== 'fe0f')
      .join('_')
}

export function buildNotoWebpUrl(codepoint: string): string {
   if (!CODEPOINT_KEY_RE.test(codepoint)) {
      throw new Error('Invalid Noto emoji codepoint key.')
   }
   return `${NOTO_ASSET_BASE_URL}${codepoint}/512.webp`
}

export function isWebpBuffer(buffer: Buffer): boolean {
   return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
   )
}

export function parseNotoAnimationApi(payload: unknown): Map<string, NotoEmojiEntry> {
   if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { icons?: unknown }).icons)) {
      throw new Error('Invalid Noto Emoji Animation API payload.')
   }

   const icons = (payload as { icons: unknown[] }).icons
   const index = new Map<string, NotoEmojiEntry>()

   for (const rawIcon of icons) {
      if (!rawIcon || typeof rawIcon !== 'object') continue
      const icon = rawIcon as {
         codepoint?: unknown
         name?: unknown
         categories?: unknown
         tags?: unknown
      }

      if (typeof icon.codepoint !== 'string') continue
      const codepoint = icon.codepoint.trim().toLowerCase()
      if (!CODEPOINT_KEY_RE.test(codepoint)) continue

      const entry: NotoEmojiEntry = {
         codepoint,
         name: typeof icon.name === 'string' ? icon.name : undefined,
         categories: Array.isArray(icon.categories)
            ? icon.categories.filter((c): c is string => typeof c === 'string')
            : undefined,
         tags: Array.isArray(icon.tags)
            ? icon.tags.filter((t): t is string => typeof t === 'string')
            : undefined
      }

      index.set(codepoint, entry)

      const stripped = stripFe0fFromCodepoint(codepoint)
      if (stripped && stripped !== codepoint && !index.has(stripped)) {
         index.set(stripped, entry)
      }
   }

   if (index.size === 0) {
      throw new Error('No valid animated emoji entries found in Noto API.')
   }

   return index
}

export async function loadNotoAnimationIndex(
   fetchFn: typeof fetch = fetch,
   forceRefresh = false
): Promise<Map<string, NotoEmojiEntry>> {
   const now = Date.now()
   if (!forceRefresh && cachedIndex && now < cacheExpiresAt) {
      return cachedIndex
   }

   if (!forceRefresh && pendingLoad) {
      return pendingLoad
   }

   const loadPromise = (async () => {
      const res = await fetchFn(NOTO_ANIMATION_API_URL, {
         headers: { 'user-agent': DEFAULT_USER_AGENT },
         signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (!res.ok) {
         throw new Error(`Failed to fetch Noto Emoji Animation index (${res.status}).`)
      }

      const payload: unknown = await res.json()
      const index = parseNotoAnimationApi(payload)
      cachedIndex = index
      cacheExpiresAt = Date.now() + INDEX_CACHE_TTL_MS
      return index
   })()

   pendingLoad = loadPromise
   try {
      return await loadPromise
   } finally {
      if (pendingLoad === loadPromise) {
         pendingLoad = null
      }
   }
}

export async function scrapeNotoEmojiAnimation(
   emoji: string,
   fetchFn: typeof fetch = fetch
): Promise<NotoEmojiAnimationResult | null> {
   const key = toNotoCodepointKey(emoji)
   if (!key) return null

   const index = await loadNotoAnimationIndex(fetchFn)
   const entry = index.get(key) ?? index.get(stripFe0fFromCodepoint(key))
   if (!entry) return null

   const url = buildNotoWebpUrl(entry.codepoint)
   const res = await fetchFn(url, {
      headers: { 'user-agent': DEFAULT_USER_AGENT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
   })
   if (!res.ok) return null

   const contentLengthHeader = res.headers.get('content-length')
   if (contentLengthHeader) {
      const declaredSize = Number.parseInt(contentLengthHeader, 10)
      if (Number.isFinite(declaredSize) && declaredSize > MAX_STICKER_BYTES) return null
   }

   const buffer = Buffer.from(await res.arrayBuffer())
   if (buffer.length === 0 || buffer.length > MAX_STICKER_BYTES || !isWebpBuffer(buffer)) {
      return null
   }

   return { url, codepoint: entry.codepoint, buffer }
}
