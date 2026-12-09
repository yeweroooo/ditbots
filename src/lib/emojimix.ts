export const TIKOLU_BASE_URL = 'https://tikolu.net/emojimix/'
export const EMOJI_KITCHEN_BASE_URL = 'https://www.gstatic.com/android/keyboard/emojikitchen/'
const INDEX_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const REQUEST_TIMEOUT_MS = 15_000
const DEFAULT_USER_AGENT =
   'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

export interface TikoluEmojiEntry {
   codepoints: readonly number[]
   slug: string
   date: string
}

export interface EmojimixResult {
   url: string
   buffer: Buffer
}

let cachedIndex: Map<string, TikoluEmojiEntry> | null = null
let cacheExpiresAt = 0
let pendingLoad: Promise<Map<string, TikoluEmojiEntry>> | null = null

export function clearTikoluEmojiCache(): void {
   cachedIndex = null
   cacheExpiresAt = 0
   pendingLoad = null
}

export function toEmojiSlug(emoji: string): string {
   const chars = [...emoji.trim()]
   if (!chars.length) return ''
   return chars
      .map((char) => {
         const cp = char.codePointAt(0)
         return cp === undefined ? '' : `u${cp.toString(16)}`
      })
      .filter(Boolean)
      .join('-')
}

function stripVariationSelectorSlug(slug: string): string {
   return slug
      .split('-')
      .filter((part) => part && part !== 'ufe0f')
      .join('-')
}

export function extractEmojisScriptPath(html: string): string {
   const defaultUrl = new URL('emojis.js', TIKOLU_BASE_URL).toString()
   const match = html.match(/<script\b[^>]*\bsrc=["']([^"']*emojis\.js[^"']*)["']/i)
   if (!match?.[1]) return defaultUrl

   try {
      const resolved = new URL(match[1], TIKOLU_BASE_URL)
      if (resolved.origin !== 'https://tikolu.net') return defaultUrl
      return resolved.toString()
   } catch {
      return defaultUrl
   }
}

function stripJsCommentsOutsideStrings(source: string): string {
   let out = ''
   let inString = false
   let quoteChar = ''
   let escaped = false

   for (let i = 0; i < source.length; i += 1) {
      const ch = source[i]
      if (inString) {
         out += ch
         if (escaped) {
            escaped = false
         } else if (ch === '\\') {
            escaped = true
         } else if (ch === quoteChar) {
            inString = false
         }
         continue
      }

      if (ch === '"' || ch === "'") {
         inString = true
         quoteChar = ch
         out += ch
         continue
      }

      if (ch === '/' && source[i + 1] === '*') {
         const end = source.indexOf('*/', i + 2)
         if (end === -1) break
         i = end + 1
         continue
      }

      if (ch === '/' && source[i + 1] === '/') {
         const nl = source.indexOf('\n', i + 2)
         if (nl === -1) break
         i = nl - 1
         continue
      }

      out += ch
   }

   return out
}

function extractJsArrayLiteral(source: string, assignmentPattern: RegExp): string | null {
   const match = assignmentPattern.exec(source)
   if (!match) return null

   const start = source.indexOf('[', match.index)
   if (start === -1) return null

   let depth = 0
   let inString = false
   let quoteChar = ''
   let escaped = false

   for (let i = start; i < source.length; i += 1) {
      const ch = source[i]
      if (inString) {
         if (escaped) {
            escaped = false
         } else if (ch === '\\') {
            escaped = true
         } else if (ch === quoteChar) {
            inString = false
         }
         continue
      }

      if (ch === '"' || ch === "'") {
         inString = true
         quoteChar = ch
         continue
      }

      if (ch === '/' && source[i + 1] === '*') {
         const end = source.indexOf('*/', i + 2)
         if (end === -1) return null
         i = end + 1
         continue
      }

      if (ch === '/' && source[i + 1] === '/') {
         const nl = source.indexOf('\n', i + 2)
         if (nl === -1) return null
         i = nl - 1
         continue
      }

      if (ch === '[') {
         depth += 1
      } else if (ch === ']') {
         depth -= 1
         if (depth === 0) {
            return source.slice(start, i + 1)
         }
      }
   }

   return null
}

export function parseTikoluEmojisScript(scriptText: string): Map<string, TikoluEmojiEntry> {
   const arrayLiteral = extractJsArrayLiteral(scriptText, /\bconst\s+emojis\s*=\s*/m)
   if (!arrayLiteral) {
      throw new Error('Failed to locate emojis list in Tikolu script.')
   }

   const withoutComments = stripJsCommentsOutsideStrings(arrayLiteral)
   const sanitizedJson = withoutComments.replace(/,\s*([\]}])/g, '$1')
   const parsed: unknown = JSON.parse(sanitizedJson)
   if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('Parsed Tikolu emojis list is empty or invalid.')
   }

   const index = new Map<string, TikoluEmojiEntry>()

   for (const item of parsed) {
      if (!Array.isArray(item) || item.length < 2) continue
      const [rawCodepoints, rawDate] = item as [unknown, unknown]
      if (!Array.isArray(rawCodepoints) || typeof rawDate !== 'string' || !/^\d{8}$/.test(rawDate)) {
         continue
      }

      const codepoints = rawCodepoints.filter(
         (cp): cp is number => typeof cp === 'number' && Number.isInteger(cp) && cp > 0
      )
      if (codepoints.length !== rawCodepoints.length || codepoints.length === 0) continue

      const slug = codepoints.map((cp) => `u${cp.toString(16)}`).join('-')
      const entry: TikoluEmojiEntry = { codepoints, slug, date: rawDate }
      index.set(slug, entry)

      const strippedSlug = stripVariationSelectorSlug(slug)
      if (strippedSlug && strippedSlug !== slug && !index.has(strippedSlug)) {
         index.set(strippedSlug, entry)
      }
   }

   if (index.size === 0) {
      throw new Error('No valid emoji entries parsed from Tikolu script.')
   }

   return index
}

export function buildTikoluCandidateUrls(
   first: TikoluEmojiEntry,
   second: TikoluEmojiEntry
): string[] {
   const primary = `${EMOJI_KITCHEN_BASE_URL}${first.date}/${first.slug}/${first.slug}_${second.slug}.png`
   const swapped = `${EMOJI_KITCHEN_BASE_URL}${second.date}/${second.slug}/${second.slug}_${first.slug}.png`
   return primary === swapped ? [primary] : [primary, swapped]
}

export async function loadTikoluEmojiIndex(
   fetchFn: typeof fetch = fetch,
   forceRefresh = false
): Promise<Map<string, TikoluEmojiEntry>> {
   const now = Date.now()
   if (!forceRefresh && cachedIndex && now < cacheExpiresAt) {
      return cachedIndex
   }

   if (!forceRefresh && pendingLoad) {
      return pendingLoad
   }

   const requestHeaders = { 'user-agent': DEFAULT_USER_AGENT }

   const loadPromise = (async () => {
      const pageRes = await fetchFn(TIKOLU_BASE_URL, {
         headers: requestHeaders,
         signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (!pageRes.ok) {
         throw new Error(`Failed to fetch Tikolu emojimix page (${pageRes.status}).`)
      }

      const html = await pageRes.text()
      const scriptUrl = extractEmojisScriptPath(html)

      const scriptRes = await fetchFn(scriptUrl, {
         headers: requestHeaders,
         signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (!scriptRes.ok) {
         throw new Error(`Failed to fetch Tikolu emojis script (${scriptRes.status}).`)
      }

      const scriptText = await scriptRes.text()
      const index = parseTikoluEmojisScript(scriptText)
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

function lookupEmoji(
   index: Map<string, TikoluEmojiEntry>,
   emoji: string
): TikoluEmojiEntry | null {
   const slug = toEmojiSlug(emoji)
   if (!slug) return null
   return index.get(slug) ?? index.get(stripVariationSelectorSlug(slug)) ?? null
}

export async function scrapeTikoluEmojimix(
   emoji1: string,
   emoji2: string,
   fetchFn: typeof fetch = fetch
): Promise<EmojimixResult | null> {
   const index = await loadTikoluEmojiIndex(fetchFn)
   const first = lookupEmoji(index, emoji1)
   const second = lookupEmoji(index, emoji2)
   if (!first || !second) return null

   const candidateUrls = buildTikoluCandidateUrls(first, second)

   for (const url of candidateUrls) {
      const res = await fetchFn(url, {
         headers: { 'user-agent': DEFAULT_USER_AGENT },
         signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (!res.ok) continue

      const contentType = res.headers.get('content-type')?.toLowerCase() ?? ''
      if (!contentType.startsWith('image/')) continue

      const contentLengthHeader = res.headers.get('content-length')
      if (contentLengthHeader) {
         const declaredSize = Number.parseInt(contentLengthHeader, 10)
         if (Number.isFinite(declaredSize) && declaredSize > MAX_IMAGE_BYTES) continue
      }

      const buffer = Buffer.from(await res.arrayBuffer())
      if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) continue

      return { url, buffer }
   }

   return null
}
