import { decode } from 'html-entities'

export const DEFAULT_SIPUTZX_BASE_URL = 'https://api.siputzx.my.id'
export const DEFAULT_SIPUTZX_TIMEOUT_MS = 25_000
export const MAX_SIPUTZX_JSON_BYTES = 5 * 1024 * 1024
const RETRY_DELAY_MS = 400
const RETRYABLE_HTTP_STATUS = new Set([502, 503, 504])
const DEFAULT_USER_AGENT =
   'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

export interface SiputzxClientOptions {
   fetchFn?: typeof fetch
   baseUrl?: string
   timeoutMs?: number
}

export interface SiputzxEnvelope<T = unknown> {
   status?: boolean
   data?: T
   error?: string
   message?: string
   code?: number | string
}

export class SiputzxError extends Error {
   readonly status?: number
   readonly endpoint: string

   constructor(message: string, endpoint: string, status?: number) {
      super(message)
      this.name = 'SiputzxError'
      this.endpoint = endpoint
      this.status = status
   }
}

export interface SiputzxStatusResult {
   ok: boolean
   latencyMs: number
   baseUrl: string
   endpointCount: number
   title: string
   version: string
   error?: string
}

export interface SiputzxBmkgData {
   latitude: string
   longitude: string
   magnitude: string
   depth: string
   time: string
   location: string
   potential: string
   felt: string
   shakemapUrl: string | null
}

export interface SiputzxChordResult {
   title: string
   artist: string
   link: string | null
   chord: string
}

export interface SiputzxWebResult {
   title: string
   description: string
   url: string
}

export interface SiputzxFacebookMedia {
   title: string
   duration: string
   hd: string | null
   sd: string | null
   thumbnail: string | null
}

export interface SiputzxMediaItem {
   url: string
   type: 'video' | 'image'
}

export interface SiputzxTiktokMedia {
   id: string
   authorName: string
   authorHandle: string
   caption: string
   video: string | null
   videoWM: string | null
   audio: string | null
   musicTitle: string
   photos: string[]
}

export interface SiputzxIgProfile {
   username: string
   fullName: string
   posts: number
   followers: number
   following: number
   bio: string
   isPrivate: boolean
   isVerified: boolean
   photoUrl: string | null
}

export interface SiputzxYoutubeSearchItem {
   videoId: string
   url: string
   title: string
   duration: string
   thumbnail: string | null
   views: number
   author: string
}

export interface SiputzxYoutubeMedia {
   title: string
   duration: string
   thumbnail: string | null
   url: string
   quality: string
   size: string
   ext: string
   filename: string
}

interface NineXBuddyFormat {
   type?: string | null
   ext?: string | null
   quality?: string | null
   size?: string | null
   external?: boolean
   url?: string | null
}

interface NineXBuddyPayload {
   ok?: boolean
   title?: string | null
   duration?: string | null
   thumb?: string | null
   formats?: NineXBuddyFormat[]
}

interface UmmyUrlEntry {
   url?: string | null
   ext?: string | null
   type?: string | null
   name?: string | null
   quality?: string | number | null
   subname?: string | null
   no_audio?: boolean
   isConverterUI?: boolean
}

interface UmmyPayload {
   error?: string
   code?: string
   message?: string
   meta?: {
      title?: string | null
      duration?: string | null
   }
   thumb?: string | null
   url?: UmmyUrlEntry[]
   result?: Array<{
      user?: Record<string, unknown>
      [key: string]: unknown
   }>
}

function asRecord(value: unknown): Record<string, unknown> | null {
   return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
}

function readString(value: unknown): string {
   return typeof value === 'string' ? value.trim() : ''
}

function readNumber(value: unknown): number {
   return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

export function getSiputzxBaseUrl(override?: string): string {
   const raw = (override ?? process.env.SIPUTZX_API_ENDPOINT ?? DEFAULT_SIPUTZX_BASE_URL).trim()
   if (!raw) return DEFAULT_SIPUTZX_BASE_URL

   let parsed: URL
   try {
      parsed = new URL(raw)
   } catch {
      throw new Error(`Invalid SIPUTZX_API_ENDPOINT URL: ${raw}`)
   }

   if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Unsupported SIPUTZX_API_ENDPOINT protocol: ${parsed.protocol}`)
   }

   return parsed.origin + parsed.pathname.replace(/\/+$/, '')
}

export function isSafeHttpUrl(raw: unknown): raw is string {
   if (typeof raw !== 'string') return false
   const trimmed = raw.trim()
   if (!trimmed) return false

   try {
      const parsed = new URL(trimmed)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
      if (parsed.username || parsed.password) return false
      return parsed.hostname.length > 0
   } catch {
      return false
   }
}

export function normalizeMediaUrl(raw: unknown, allowProtocolRelative = false): string | null {
   if (typeof raw !== 'string') return null
   let candidate = raw.trim()
   if (!candidate || candidate.startsWith('#')) return null
   if (candidate.startsWith('/') && !candidate.startsWith('//')) return null

   if (candidate.startsWith('//')) {
      if (!allowProtocolRelative) return null
      candidate = `https:${candidate}`
   }

   return isSafeHttpUrl(candidate) ? candidate : null
}

function buildSiputzxUrl(
   baseUrl: string,
   apiPath: string,
   params?: Record<string, string | undefined>
): URL {
   const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`
   const target = new URL(`${baseUrl}${normalizedPath}`)
   if (params) {
      for (const [key, value] of Object.entries(params)) {
         if (value !== undefined && value !== '') {
            target.searchParams.set(key, value)
         }
      }
   }
   return target
}

async function readBoundedText(res: Response, endpoint: string, maxBytes: number): Promise<string> {
   const declared = res.headers.get('content-length')
   if (declared) {
      const parsedLen = Number.parseInt(declared, 10)
      if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
         throw new SiputzxError(`Siputzx response exceeded ${maxBytes} bytes.`, endpoint, res.status)
      }
   }

   const text = await res.text()
   if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new SiputzxError(`Siputzx response exceeded ${maxBytes} bytes.`, endpoint, res.status)
   }
   return text
}

function isAbortLikeError(error: unknown): boolean {
   return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
}

async function fetchJsonWithSingleRetry(
   url: URL,
   endpoint: string,
   options: SiputzxClientOptions
): Promise<{ status: number; payload: unknown }> {
   const fetchFn = options.fetchFn ?? fetch
   const timeoutMs = options.timeoutMs ?? DEFAULT_SIPUTZX_TIMEOUT_MS

   for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
         const res = await fetchFn(url.toString(), {
            headers: {
               accept: 'application/json',
               'user-agent': DEFAULT_USER_AGENT
            },
            signal: AbortSignal.timeout(timeoutMs)
         })

         const text = await readBoundedText(res, endpoint, MAX_SIPUTZX_JSON_BYTES)
         let payload: unknown
         try {
            payload = JSON.parse(text)
         } catch {
            if (attempt === 0 && RETRYABLE_HTTP_STATUS.has(res.status)) {
               await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
               continue
            }
            throw new SiputzxError(
               `Siputzx returned non-JSON payload (HTTP ${res.status}).`,
               endpoint,
               res.status
            )
         }

         if (!res.ok) {
            if (attempt === 0 && RETRYABLE_HTTP_STATUS.has(res.status)) {
               await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
               continue
            }
            const record = asRecord(payload)
            const msg = readString(record?.error) || readString(record?.message) || `HTTP ${res.status}`
            throw new SiputzxError(msg, endpoint, res.status)
         }

         return { status: res.status, payload }
      } catch (error) {
         if (error instanceof SiputzxError) throw error
         if (isAbortLikeError(error)) {
            throw new SiputzxError(`Request to Siputzx timed out after ${timeoutMs}ms.`, endpoint)
         }
         if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
            continue
         }
         const msg = error instanceof Error ? error.message : String(error)
         throw new SiputzxError(msg, endpoint)
      }
   }

   throw new SiputzxError('Siputzx request failed after retry.', endpoint)
}

export async function siputzxFetchJson<T>(
   apiPath: string,
   params?: Record<string, string | undefined>,
   options: SiputzxClientOptions = {}
): Promise<SiputzxEnvelope<T>> {
   const baseUrl = getSiputzxBaseUrl(options.baseUrl)
   const url = buildSiputzxUrl(baseUrl, apiPath, params)
   const { status, payload } = await fetchJsonWithSingleRetry(url, apiPath, options)

   const envelope = asRecord(payload)
   if (!envelope) {
      throw new SiputzxError('Siputzx returned an unexpected payload type.', apiPath, status)
   }

   if (envelope.status === false) {
      const msg = readString(envelope.error) || readString(envelope.message) || 'Siputzx returned status=false.'
      throw new SiputzxError(msg, apiPath, status)
   }

   return envelope as unknown as SiputzxEnvelope<T>
}

export async function fetchSiputzxStatus(
   options: SiputzxClientOptions = {}
): Promise<SiputzxStatusResult> {
   const baseUrl = getSiputzxBaseUrl(options.baseUrl)
   const startedAt = Date.now()

   try {
      const url = buildSiputzxUrl(baseUrl, '/api/openapi.json')
      const { payload } = await fetchJsonWithSingleRetry(url, '/api/openapi.json', options)
      const spec = asRecord(payload)
      const info = asRecord(spec?.info)
      const paths = asRecord(spec?.paths)

      return {
         ok: Boolean(paths && Object.keys(paths).length > 0),
         latencyMs: Date.now() - startedAt,
         baseUrl,
         endpointCount: paths ? Object.keys(paths).length : 0,
         title: readString(info?.title) || 'API SIPUTZX',
         version: readString(info?.version) || '1.0.0'
      }
   } catch (error) {
      return {
         ok: false,
         latencyMs: Date.now() - startedAt,
         baseUrl,
         endpointCount: 0,
         title: 'API SIPUTZX',
         version: '-',
         error: error instanceof Error ? error.message : String(error)
      }
   }
}

export async function fetchSiputzxBmkg(
   options: SiputzxClientOptions = {}
): Promise<SiputzxBmkgData | null> {
   const res = await siputzxFetchJson<Record<string, unknown>>('/api/info/bmkg', undefined, options)
   const auto = asRecord(res.data?.auto)
   const infoGempa = asRecord(auto?.Infogempa)
   const gempa = asRecord(infoGempa?.gempa)
   if (!gempa) return null

   const tanggal = readString(gempa.Tanggal)
   const jam = readString(gempa.Jam)
   const time = [tanggal, jam].filter(Boolean).join(' ') || readString(gempa.DateTime) || '-'
   const shakemapUrl = normalizeMediaUrl(gempa.downloadShakemap)

   return {
      latitude: readString(gempa.Lintang) || '-',
      longitude: readString(gempa.Bujur) || '-',
      magnitude: readString(gempa.Magnitude) || '-',
      depth: readString(gempa.Kedalaman) || '-',
      time,
      location: readString(gempa.Wilayah) || '-',
      potential: readString(gempa.Potensi),
      felt: readString(gempa.Dirasakan),
      shakemapUrl
   }
}

export async function fetchSiputzxChord(
   query: string,
   options: SiputzxClientOptions = {}
): Promise<SiputzxChordResult | null> {
   const res = await siputzxFetchJson<Array<Record<string, unknown>>>(
      '/api/s/gitagram',
      { search: query.trim() },
      options
   )
   if (!Array.isArray(res.data) || !res.data.length) return null

   for (const item of res.data) {
      const chord = readString(item?.detail)
      if (!chord) continue
      const link = normalizeMediaUrl(item?.link)
      return {
         title: decode(readString(item?.title)) || '-',
         artist: decode(readString(item?.artist)) || '-',
         link,
         chord
      }
   }

   return null
}

export async function searchSiputzxWeb(
   query: string,
   options: SiputzxClientOptions = {}
): Promise<SiputzxWebResult[]> {
   const res = await siputzxFetchJson<{ results?: Array<Record<string, unknown>> }>(
      '/api/s/duckduckgo',
      { query: query.trim() },
      options
   )
   const items = res.data?.results
   if (!Array.isArray(items)) return []

   const results: SiputzxWebResult[] = []
   for (const item of items) {
      const url = normalizeMediaUrl(item?.url)
      if (!url) continue
      results.push({
         title: decode(readString(item?.title)) || '-',
         description: decode(readString(item?.snippet)) || '-',
         url
      })
   }
   return results
}

export async function searchSiputzxImages(
   query: string,
   options: SiputzxClientOptions = {}
): Promise<string[]> {
   const res = await siputzxFetchJson<unknown[]>('/api/s/bimg', { query: query.trim() }, options)
   if (!Array.isArray(res.data)) return []

   const seen = new Set<string>()
   const urls: string[] = []
   for (const raw of res.data) {
      const url = normalizeMediaUrl(raw)
      if (!url || seen.has(url)) continue
      seen.add(url)
      urls.push(url)
   }
   return urls
}

export async function searchSiputzxPinterest(
   query: string,
   options: SiputzxClientOptions = {}
): Promise<string[]> {
   const res = await siputzxFetchJson<Array<Record<string, unknown>>>(
      '/api/s/pinterest',
      { query: query.trim(), type: 'image' },
      options
   )
   if (!Array.isArray(res.data)) return []

   const seen = new Set<string>()
   const urls: string[] = []
   for (const item of res.data) {
      const url = normalizeMediaUrl(item?.image_url)
      if (!url || seen.has(url)) continue
      seen.add(url)
      urls.push(url)
   }
   return urls
}

export async function fetchSiputzxFacebook(
   url: string,
   options: SiputzxClientOptions = {}
): Promise<SiputzxFacebookMedia | null> {
   const res = await siputzxFetchJson<{
      title?: string
      duration?: string
      thumbnail?: string
      downloads?: Array<{ quality?: string; type?: string; url?: string }>
   }>('/api/d/facebook', { url: url.trim() }, options)

   const downloads = res.data?.downloads
   if (!Array.isArray(downloads) || !downloads.length) return null

   let hd: string | null = null
   let sd: string | null = null

   for (const entry of downloads) {
      const mediaUrl = normalizeMediaUrl(entry?.url)
      if (!mediaUrl) continue
      const quality = readString(entry?.quality).toLowerCase()
      if (!hd && /(?:4k|1080p|720p|\bhd\b)/i.test(quality)) {
         hd = mediaUrl
      } else if (!sd && /(?:360p|480p|\bsd\b)/i.test(quality)) {
         sd = mediaUrl
      } else if (!hd) {
         hd = mediaUrl
      } else if (!sd && mediaUrl !== hd) {
         sd = mediaUrl
      }
   }

   if (sd && sd === hd) sd = null
   if (!hd && !sd) return null

   return {
      title: decode(readString(res.data?.title)),
      duration: readString(res.data?.duration),
      hd,
      sd,
      thumbnail: normalizeMediaUrl(res.data?.thumbnail)
   }
}

function filterNineXBuddyPrimaryFormats(formats: NineXBuddyFormat[]): NineXBuddyFormat[] {
   const usable = formats.filter((f) => !f.external && normalizeMediaUrl(f.url) !== null)
   const nonBackup = usable.filter((f) => !/\bbackup\b/i.test(readString(f.quality)))
   return nonBackup.length > 0 ? nonBackup : usable
}

export async function fetchSiputzxTiktok(
   url: string,
   options: SiputzxClientOptions = {}
): Promise<SiputzxTiktokMedia | null> {
   const target = url.trim()

   try {
      const res = await siputzxFetchJson<{
         success?: boolean
         id?: string
         username?: string
         author?: string
         description?: string
         video?: {
            hd?: { url?: string; source?: string }
            sd?: { url?: string; source?: string }
            watermark?: { url?: string; source?: string }
         }
         images?: Array<string | { url?: string }>
         music?: {
            title?: string
            url?: string
            source?: string
         }
      }>('/api/d/tiktok', { url: target }, options)

      const data = res.data
      if (data && data.success !== false) {
         const video =
            normalizeMediaUrl(data.video?.hd?.url) ??
            normalizeMediaUrl(data.video?.sd?.url) ??
            normalizeMediaUrl(data.video?.hd?.source) ??
            normalizeMediaUrl(data.video?.sd?.source)
         const videoWM =
            normalizeMediaUrl(data.video?.watermark?.url) ??
            normalizeMediaUrl(data.video?.watermark?.source)
         const audio =
            normalizeMediaUrl(data.music?.url) ?? normalizeMediaUrl(data.music?.source)

         const photos: string[] = []
         if (Array.isArray(data.images)) {
            for (const entry of data.images) {
               const imgUrl = normalizeMediaUrl(typeof entry === 'string' ? entry : entry?.url)
               if (imgUrl) photos.push(imgUrl)
            }
         }

         if (video || videoWM || audio || photos.length) {
            return {
               id: readString(data.id) || '-',
               authorName: decode(readString(data.author)) || '-',
               authorHandle: readString(data.username) || '-',
               caption: decode(readString(data.description)) || '-',
               video,
               videoWM,
               audio,
               musicTitle: decode(readString(data.music?.title)) || '-',
               photos
            }
         }
      }
   } catch {
      // Fall back to 9xbuddy when the primary TikTok node fails or rate-limits.
   }

   const fallback = await siputzxFetchJson<NineXBuddyPayload>('/api/d/9xbuddy', { url: target }, options)
   const formats = Array.isArray(fallback.data?.formats) ? fallback.data.formats : []
   const candidates = filterNineXBuddyPrimaryFormats(formats)

   let video: string | null = null
   let videoWM: string | null = null
   let audio: string | null = null
   const photos: string[] = []

   for (const fmt of candidates) {
      const mediaUrl = normalizeMediaUrl(fmt.url)
      if (!mediaUrl) continue
      const ext = readString(fmt.ext).toLowerCase()
      const quality = readString(fmt.quality).toLowerCase()
      const type = readString(fmt.type).toLowerCase()

      if (type === 'audio' || ext === 'm4a' || ext === 'mp3') {
         if (!audio) audio = mediaUrl
         continue
      }
      if (ext === 'mp4' || type === 'video') {
         if (quality.includes('watermark')) {
            if (!videoWM) videoWM = mediaUrl
         } else if (!video) {
            video = mediaUrl
         }
         continue
      }
      if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp' || type === 'image') {
         photos.push(mediaUrl)
      }
   }

   if (!video && !videoWM && !audio && !photos.length) return null

   return {
      id: '-',
      authorName: '-',
      authorHandle: '-',
      caption: decode(readString(fallback.data?.title)) || '-',
      video,
      videoWM,
      audio,
      musicTitle: '-',
      photos
   }
}

function extract9xBuddyMediaList(formats: NineXBuddyFormat[]): SiputzxMediaItem[] {
   const candidates = filterNineXBuddyPrimaryFormats(formats)
   const seen = new Set<string>()
   const items: SiputzxMediaItem[] = []

   for (const fmt of candidates) {
      const mediaUrl = normalizeMediaUrl(fmt.url)
      if (!mediaUrl || seen.has(mediaUrl)) continue
      const ext = readString(fmt.ext).toLowerCase()
      const type = readString(fmt.type).toLowerCase()

      if (type === 'audio' || type === 'subs' || ext === 'srt' || ext === 'vtt') continue
      if (ext === 'mp4' || type === 'video') {
         seen.add(mediaUrl)
         items.push({ url: mediaUrl, type: 'video' })
      } else if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp' || type === 'image') {
         seen.add(mediaUrl)
         items.push({ url: mediaUrl, type: 'image' })
      }
   }

   return items
}

function extractUmmyMediaList(data: UmmyPayload | undefined): SiputzxMediaItem[] {
   if (!data || !Array.isArray(data.url)) return []
   const seen = new Set<string>()
   const items: SiputzxMediaItem[] = []

   for (const entry of data.url) {
      if (entry?.isConverterUI) continue
      const mediaUrl = normalizeMediaUrl(entry?.url)
      if (!mediaUrl || seen.has(mediaUrl)) continue
      const ext = readString(entry?.ext).toLowerCase()
      const type = readString(entry?.type).toLowerCase()
      seen.add(mediaUrl)
      items.push({
         url: mediaUrl,
         type: ext === 'mp4' || type === 'video' || type === 'mp4' ? 'video' : 'image'
      })
   }

   return items
}

export async function fetchSiputzxInstagram(
   url: string,
   options: SiputzxClientOptions = {}
): Promise<SiputzxMediaItem[]> {
   const target = url.trim()

   try {
      const primary = await siputzxFetchJson<NineXBuddyPayload>('/api/d/9xbuddy', { url: target }, options)
      const formats = Array.isArray(primary.data?.formats) ? primary.data.formats : []
      const items = extract9xBuddyMediaList(formats)
      // 9xbuddy includes both a cover JPG and an MP4 for single-video posts; prefer video when present.
      const videos = items.filter((item) => item.type === 'video')
      if (videos.length > 0) return videos
      if (items.length > 0) return items
   } catch {
      // Fall back to ummy when 9xbuddy times out or fails on Instagram.
   }

   const fallback = await siputzxFetchJson<UmmyPayload>('/api/d/ummy', { url: target }, options)
   if (fallback.data?.error) return []
   return extractUmmyMediaList(fallback.data)
}

export async function fetchSiputzxThreads(
   url: string,
   options: SiputzxClientOptions = {}
): Promise<SiputzxMediaItem[]> {
   const res = await siputzxFetchJson<NineXBuddyPayload>('/api/d/9xbuddy', { url: url.trim() }, options)
   const formats = Array.isArray(res.data?.formats) ? res.data.formats : []
   const items = extract9xBuddyMediaList(formats)
   const videos = items.filter((item) => item.type === 'video')
   return videos.length > 0 ? videos : items
}

function isBlockedPinterestTrackerUrl(rawUrl: string): boolean {
   try {
      return new URL(rawUrl).hostname.toLowerCase() === 'ct.pinterest.com'
   } catch {
      return true
   }
}

function parse9xbuddyPinterest(formats: NineXBuddyFormat[]): SiputzxMediaItem[] {
   const candidates = filterNineXBuddyPrimaryFormats(formats).filter((fmt) => {
      const url = normalizeMediaUrl(fmt.url)
      return url !== null && !isBlockedPinterestTrackerUrl(url)
   })

   const videos: SiputzxMediaItem[] = []
   const images: Array<{ url: string; quality: string }> = []

   for (const fmt of candidates) {
      const url = normalizeMediaUrl(fmt.url)
      if (!url) continue
      const ext = readString(fmt.ext).toLowerCase()
      const type = readString(fmt.type).toLowerCase()
      const quality = readString(fmt.quality).toLowerCase()

      if (ext === 'mp4' || type === 'video') {
         if (!videos.some((v) => v.url === url)) {
            videos.push({ url, type: 'video' })
         }
      } else if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp' || type === 'image') {
         images.push({ url, quality })
      }
   }

   if (videos.length > 0) return videos
   if (!images.length) return []

   const orig = images.find((img) => img.quality === 'orig') ?? images[0]
   return [{ url: orig.url, type: 'image' }]
}

function parseUmmyPinterest(data: UmmyPayload | undefined): SiputzxMediaItem[] {
   return extractUmmyMediaList(data).filter((item) => !isBlockedPinterestTrackerUrl(item.url))
}

function isPinterestShortUrl(rawUrl: string): boolean {
   try {
      return /(?:^|\.)pin\.it$/i.test(new URL(rawUrl.trim()).hostname)
   } catch {
      return false
   }
}

export async function fetchSiputzxPinterestMedia(
   url: string,
   options: SiputzxClientOptions = {}
): Promise<SiputzxMediaItem[]> {
   const target = url.trim()

   if (isPinterestShortUrl(target)) {
      try {
         const primary = await siputzxFetchJson<UmmyPayload>('/api/d/ummy', { url: target }, options)
         const items = parseUmmyPinterest(primary.data)
         if (items.length > 0) return items
      } catch {
         // Fall through to 9xbuddy if ummy fails for a pin.it URL.
      }

      const fallback = await siputzxFetchJson<NineXBuddyPayload>('/api/d/9xbuddy', { url: target }, options)
      return parse9xbuddyPinterest(Array.isArray(fallback.data?.formats) ? fallback.data.formats : [])
   }

   try {
      const primary = await siputzxFetchJson<NineXBuddyPayload>('/api/d/9xbuddy', { url: target }, options)
      const items = parse9xbuddyPinterest(Array.isArray(primary.data?.formats) ? primary.data.formats : [])
      if (items.length > 0) return items
   } catch {
      // Fall through to ummy if 9xbuddy fails for a pinterest.com URL.
   }

   const fallback = await siputzxFetchJson<UmmyPayload>('/api/d/ummy', { url: target }, options)
   return parseUmmyPinterest(fallback.data)
}

export async function fetchSiputzxIgStalk(
   username: string,
   options: SiputzxClientOptions = {}
): Promise<SiputzxIgProfile | null> {
   const clean = username.trim().replace(/^@+/, '')
   if (!clean) return null

   const res = await siputzxFetchJson<UmmyPayload>('/api/d/ummy', { url: clean }, options)
   const firstResult = Array.isArray(res.data?.result) ? res.data.result[0] : undefined
   if (!firstResult) return null

   const userRecord = asRecord(firstResult.user) ?? asRecord(firstResult)
   if (!userRecord) return null

   const resolvedUsername = readString(userRecord.username)
   if (!resolvedUsername) return null

   const hdInfo = asRecord(userRecord.hd_profile_pic_url_info)
   const photoUrl =
      normalizeMediaUrl(userRecord.profile_pic_url_downloadable) ??
      normalizeMediaUrl(hdInfo?.url) ??
      normalizeMediaUrl(userRecord.profile_pic_url)

   return {
      username: resolvedUsername,
      fullName: readString(userRecord.full_name) || '-',
      posts: readNumber(userRecord.media_count),
      followers: readNumber(userRecord.follower_count),
      following: readNumber(userRecord.following_count),
      bio: readString(userRecord.biography) || '-',
      isPrivate: Boolean(userRecord.is_private),
      isVerified: Boolean(userRecord.is_verified),
      photoUrl
   }
}

export async function searchSiputzxYoutube(
   query: string,
   options: SiputzxClientOptions = {}
): Promise<SiputzxYoutubeSearchItem[]> {
   const res = await siputzxFetchJson<Array<Record<string, unknown>>>(
      '/api/s/youtube',
      { query: query.trim() },
      options
   )
   if (!Array.isArray(res.data)) return []

   const results: SiputzxYoutubeSearchItem[] = []
   for (const item of res.data) {
      const type = readString(item?.type).toLowerCase()
      const videoId = readString(item?.videoId)
      if ((type && type !== 'video') || !videoId) continue

      const url = normalizeMediaUrl(item?.url) ?? `https://youtube.com/watch?v=${encodeURIComponent(videoId)}`
      const durationObj = asRecord(item?.duration)
      const duration = readString(item?.timestamp) || readString(durationObj?.timestamp) || '-'
      const authorObj = asRecord(item?.author)

      results.push({
         videoId,
         url,
         title: decode(readString(item?.title)) || '-',
         duration,
         thumbnail: normalizeMediaUrl(item?.thumbnail) ?? normalizeMediaUrl(item?.image),
         views: readNumber(item?.views),
         author: readString(authorObj?.name) || '-'
      })
   }
   return results
}

function parseQualityScore(quality: string): number {
   const match = quality.match(/(\d{3,4})/)
   return match ? Number.parseInt(match[1], 10) : 0
}

function buildYoutubeFilename(title: string, ext: string, fallback: string): string {
   const cleanBase = title
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80)
   return cleanBase ? `${cleanBase}.${ext}` : fallback
}

export async function fetchSiputzxYoutubeMedia(
   url: string,
   kind: 'audio' | 'video',
   options: SiputzxClientOptions = {}
): Promise<SiputzxYoutubeMedia | null> {
   const target = url.trim()

   if (kind === 'audio') {
      const res = await siputzxFetchJson<NineXBuddyPayload>('/api/d/9xbuddy', { url: target }, options)
      const formats = Array.isArray(res.data?.formats) ? res.data.formats : []
      const audioFormats = formats.filter((fmt) => {
         if (fmt.external || readString(fmt.type).toLowerCase() !== 'audio') return false
         const mediaUrl = normalizeMediaUrl(fmt.url)
         if (!mediaUrl) return false
         // 9xbud.com backup proxy endpoints return HTTP 403 on direct fetches.
         try {
            return !/\.9xbud\.com$/i.test(new URL(mediaUrl).hostname)
         } catch {
            return false
         }
      })

      const picked =
         audioFormats.find((fmt) => !/\bbackup\b/i.test(readString(fmt.quality))) ?? audioFormats[0]
      const mediaUrl = normalizeMediaUrl(picked?.url)
      if (!picked || !mediaUrl) return null

      const title = decode(readString(res.data?.title)) || 'YouTube Audio'
      const ext = readString(picked.ext).toLowerCase() || 'm4a'
      const rawSize = readString(picked.size)

      return {
         title,
         duration: readString(res.data?.duration) || '-',
         thumbnail: normalizeMediaUrl(res.data?.thumb, true),
         url: mediaUrl,
         quality: readString(picked.quality) || '128kbps',
         size: rawSize && rawSize !== '-' && rawSize.toLowerCase() !== 'unknown' ? rawSize : '',
         ext,
         filename: buildYoutubeFilename(title, ext, `audio.${ext}`)
      }
   }

   const res = await siputzxFetchJson<UmmyPayload>('/api/d/ummy', { url: target }, options)
   const items = Array.isArray(res.data?.url) ? res.data.url : []
   const playableVideos = items
      .filter((entry) => {
         if (entry.isConverterUI || entry.no_audio) return false
         const ext = readString(entry.ext).toLowerCase()
         const mediaUrl = normalizeMediaUrl(entry.url)
         return ext === 'mp4' && mediaUrl !== null
      })
      .sort((a, b) => {
         const qa = parseQualityScore(String(a.quality ?? a.subname ?? ''))
         const qb = parseQualityScore(String(b.quality ?? b.subname ?? ''))
         return qb - qa
      })

   const picked = playableVideos[0]
   const mediaUrl = normalizeMediaUrl(picked?.url)
   if (!picked || !mediaUrl) return null

   const title = decode(readString(res.data?.meta?.title)) || 'YouTube Video'
   const qualityRaw = String(picked.quality ?? picked.subname ?? '').trim()
   const quality = qualityRaw ? (/p$/i.test(qualityRaw) ? qualityRaw : `${qualityRaw}p`) : '360p'

   return {
      title,
      duration: readString(res.data?.meta?.duration) || '-',
      thumbnail: normalizeMediaUrl(res.data?.thumb, true),
      url: mediaUrl,
      quality,
      size: '',
      ext: 'mp4',
      filename: buildYoutubeFilename(title, 'mp4', 'video.mp4')
   }
}
