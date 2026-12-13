import sharp from 'sharp'

export const SCENERY_WIDTH = 1280
export const SCENERY_HEIGHT = 720
export const DEFAULT_SCENERY_TIMEOUT_MS = 8_000
export const DEFAULT_SCENERY_POOL_TTL_MS = 30 * 60_000
export const DEFAULT_SCENERY_POOL_CAP = 48

const MAX_JSON_BYTES = 512 * 1024
const MAX_IMAGE_BYTES = 6 * 1024 * 1024
const REPLENISH_THRESHOLD = 3
const USER_AGENT = 'ditbots/1.0 (https://github.com/yeweroooo/ditbots)'

const ALLOWED_SCENERY_HOSTS = new Set([
   'w.wallhaven.cc',
   'th.wallhaven.cc',
   'www.bing.com'
])

const WALLHAVEN_QUERIES = [
   'landscape nature mountain',
   'sunset ocean scenery',
   'forest valley landscape',
   'aurora night sky mountain',
   'waterfall lake nature',
   'autumn mountain landscape'
] as const

export interface SceneryFetcherOptions {
   fetchFn?: typeof fetch
   timeoutMs?: number
   ttlMs?: number
   poolCap?: number
   randomFn?: () => number
   nowFn?: () => number
}

export function isAllowedSceneryImageUrl(rawUrl: string): boolean {
   let parsed: URL
   try {
      parsed = new URL(rawUrl.trim())
   } catch {
      return false
   }
   if (parsed.protocol !== 'https:') return false
   if (parsed.username || parsed.password) return false
   return ALLOWED_SCENERY_HOSTS.has(parsed.hostname.toLowerCase())
}

async function readBoundedBytes(res: Response, maxBytes: number): Promise<Buffer> {
   const declaredLength = Number(res.headers.get('content-length'))
   if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      await res.body?.cancel().catch(() => {})
      throw new Error(`Response exceeded max size of ${maxBytes} bytes`)
   }

   if (!res.body) {
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.byteLength > maxBytes) {
         throw new Error(`Response exceeded max size of ${maxBytes} bytes`)
      }
      return buf
   }

   const reader = res.body.getReader()
   const chunks: Uint8Array[] = []
   let total = 0

   try {
      while (true) {
         const { done, value } = await reader.read()
         if (done) break
         if (!value) continue
         total += value.byteLength
         if (total > maxBytes) {
            await reader.cancel().catch(() => {})
            throw new Error(`Response exceeded max size of ${maxBytes} bytes`)
         }
         chunks.push(value)
      }
   } finally {
      reader.releaseLock()
   }

   return Buffer.concat(chunks, total)
}

function shuffleInPlace<T>(items: T[], randomFn: () => number): T[] {
   for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(randomFn() * (i + 1))
      const tmp = items[i]
      items[i] = items[j]
      items[j] = tmp
   }
   return items
}

function buildWallhavenSeed(randomFn: () => number): string {
   const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
   let out = ''
   for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(randomFn() * chars.length)]
   }
   return out
}

function extractWallhavenUrls(payload: unknown): string[] {
   if (!payload || typeof payload !== 'object') return []
   const data = (payload as { data?: unknown }).data
   if (!Array.isArray(data)) return []

   const urls: string[] = []
   for (const item of data) {
      if (!item || typeof item !== 'object') continue
      const record = item as { path?: unknown; thumbs?: { original?: unknown; large?: unknown } }
      const candidate =
         typeof record.path === 'string'
            ? record.path
            : typeof record.thumbs?.original === 'string'
               ? record.thumbs.original
               : typeof record.thumbs?.large === 'string'
                  ? record.thumbs.large
                  : ''
      if (candidate && isAllowedSceneryImageUrl(candidate)) {
         urls.push(candidate)
      }
   }
   return urls
}

function extractBingUrls(payload: unknown): string[] {
   if (!payload || typeof payload !== 'object') return []
   const images = (payload as { images?: unknown }).images
   if (!Array.isArray(images)) return []

   const urls: string[] = []
   for (const item of images) {
      if (!item || typeof item !== 'object') continue
      const record = item as { url?: unknown; urlbase?: unknown }
      const rawPath =
         typeof record.url === 'string'
            ? record.url
            : typeof record.urlbase === 'string'
               ? `${record.urlbase}_1920x1080.jpg`
               : ''
      if (!rawPath) continue
      const resolved = rawPath.startsWith('https://') ? rawPath : `https://www.bing.com${rawPath.startsWith('/') ? '' : '/'}${rawPath}`
      if (isAllowedSceneryImageUrl(resolved)) {
         urls.push(resolved)
      }
   }
   return urls
}

export class SceneryPool {
   private readonly fetchFn: typeof fetch
   private readonly timeoutMs: number
   private readonly ttlMs: number
   private readonly poolCap: number
   private readonly randomFn: () => number
   private readonly nowFn: () => number

   private pool: string[] = []
   private expiresAt = 0
   private lastUrl: string | null = null
   private inflightReplenish: Promise<void> | null = null

   constructor(options: SceneryFetcherOptions = {}) {
      this.fetchFn = options.fetchFn ?? fetch
      this.timeoutMs = Math.max(100, options.timeoutMs ?? DEFAULT_SCENERY_TIMEOUT_MS)
      this.ttlMs = Math.max(1000, options.ttlMs ?? DEFAULT_SCENERY_POOL_TTL_MS)
      this.poolCap = Math.max(1, options.poolCap ?? DEFAULT_SCENERY_POOL_CAP)
      this.randomFn = options.randomFn ?? Math.random
      this.nowFn = options.nowFn ?? Date.now
   }

   private async fetchJson(url: string): Promise<unknown> {
      const res = await this.fetchFn(url, {
         headers: { accept: 'application/json', 'user-agent': USER_AGENT },
         signal: AbortSignal.timeout(this.timeoutMs)
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const bytes = await readBoundedBytes(res, MAX_JSON_BYTES)
      return JSON.parse(bytes.toString('utf8')) as unknown
   }

   private async fetchCandidateUrls(): Promise<string[]> {
      const query = WALLHAVEN_QUERIES[Math.floor(this.randomFn() * WALLHAVEN_QUERIES.length)]
      const seed = buildWallhavenSeed(this.randomFn)
      const wallhavenUrl =
         `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(query)}` +
         `&categories=100&purity=100&ratios=16x9&sorting=random&atleast=1280x720&seed=${seed}`

      try {
         const payload = await this.fetchJson(wallhavenUrl)
         const urls = extractWallhavenUrls(payload)
         if (urls.length > 0) return urls
      } catch {
         // Fall through to Bing Daily archive.
      }

      try {
         const bingUrl = 'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=en-US'
         const payload = await this.fetchJson(bingUrl)
         return extractBingUrls(payload)
      } catch {
         return []
      }
   }

   private async replenish(): Promise<void> {
      const fresh = await this.fetchCandidateUrls()
      if (fresh.length === 0) return

      const merged = Array.from(new Set([...this.pool, ...fresh]))
      shuffleInPlace(merged, this.randomFn)
      this.pool = merged.slice(0, this.poolCap)
      this.expiresAt = this.nowFn() + this.ttlMs
   }

   private async ensurePool(): Promise<void> {
      const now = this.nowFn()
      if (now >= this.expiresAt) {
         this.pool = []
      }
      if (this.pool.length > REPLENISH_THRESHOLD) return

      if (!this.inflightReplenish) {
         this.inflightReplenish = this.replenish().finally(() => {
            this.inflightReplenish = null
         })
      }
      await this.inflightReplenish
   }

   private pickNextUrl(): string | null {
      if (this.pool.length === 0) return null
      let idx = Math.floor(this.randomFn() * this.pool.length)
      if (this.pool.length > 1 && this.pool[idx] === this.lastUrl) {
         idx = (idx + 1) % this.pool.length
      }
      const [chosen] = this.pool.splice(idx, 1)
      this.lastUrl = chosen
      return chosen
   }

   private async downloadNormalized16x9(url: string): Promise<Buffer | null> {
      try {
         const res = await this.fetchFn(url, {
            headers: { accept: 'image/*', 'user-agent': USER_AGENT },
            signal: AbortSignal.timeout(this.timeoutMs)
         })
         if (!res.ok) return null
         if (res.redirected && res.url && !isAllowedSceneryImageUrl(res.url)) return null

         const contentType = res.headers.get('content-type') ?? ''
         if (!/^image\//i.test(contentType)) return null

         const raw = await readBoundedBytes(res, MAX_IMAGE_BYTES)
         if (raw.byteLength === 0) return null

         return await sharp(raw)
            .resize(SCENERY_WIDTH, SCENERY_HEIGHT, { fit: 'cover', position: 'centre' })
            .jpeg({ quality: 82, mozjpeg: true })
            .toBuffer()
      } catch {
         return null
      }
   }

   async getNextImage(): Promise<Buffer | null> {
      for (let attempt = 0; attempt < 2; attempt++) {
         await this.ensurePool()
         const candidate = this.pickNextUrl()
         if (!candidate) return null

         const buffer = await this.downloadNormalized16x9(candidate)
         if (buffer) return buffer
      }
      return null
   }
}

export function createSceneryFetcher(options: SceneryFetcherOptions = {}): () => Promise<Buffer | null> {
   const pool = new SceneryPool(options)
   return () => pool.getNextImage()
}

export const fetchDynamicScenery16x9 = createSceneryFetcher()
