import path from 'node:path'
import { isSafeHttpUrl, normalizeMediaUrl, type SiputzxMediaItem } from './siputzx.js'

export const DEFAULT_INFAPIS_BASE_URL = 'https://infapis.my.id'
export const DEFAULT_LYNXAPIS_BASE_URL = 'https://lynxapis.my.id'
export const DEFAULT_DAVIDCYRIL_BASE_URL = 'https://apis.davidcyriltech.my.id'
export const DEFAULT_OCR_SPACE_URL = 'https://api.ocr.space/parse/image'
export const DEFAULT_OCR_SPACE_KEY = 'helloworld'

const CATBOX_UPLOAD_URL = 'https://catbox.moe/user/api.php'
const TMPFILES_UPLOAD_URL = 'https://tmpfiles.org/api/v1/upload'
const TINYURL_API_URL = 'https://tinyurl.com/api-create.php'

const DEFAULT_TIMEOUT_MS = 25_000
const IG_STORY_MIRROR_TIMEOUT_MS = 10_000
const MAX_JSON_BYTES = 5 * 1024 * 1024
const MAX_IMAGE_BYTES = 25 * 1024 * 1024
const DEFAULT_USER_AGENT =
   'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

export interface MirrorClientOptions {
   fetchFn?: typeof fetch
   timeoutMs?: number
}

export interface MirrorMediafireData {
   title: string
   size: string
   extension: string
   mime: string
   url: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
   return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
}

function readString(value: unknown): string {
   return typeof value === 'string' ? value.trim() : ''
}

function resolveBaseUrl(override: string | undefined, envKey: string, fallback: string): string {
   const raw = (override ?? process.env[envKey] ?? fallback).trim()
   if (!raw) return fallback

   const parsed = new URL(raw)
   if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Unsupported URL protocol for ${envKey}: ${parsed.protocol}`)
   }
   return parsed.origin + parsed.pathname.replace(/\/+$/, '')
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
   const declared = res.headers.get('content-length')
   if (declared) {
      const len = Number.parseInt(declared, 10)
      if (Number.isFinite(len) && len > maxBytes) {
         throw new Error(`Response exceeded ${maxBytes} bytes.`)
      }
   }

   const text = await res.text()
   if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error(`Response exceeded ${maxBytes} bytes.`)
   }
   return text
}

async function fetchJsonRecord(
   url: string,
   options: MirrorClientOptions = {}
): Promise<Record<string, unknown> | null> {
   const fetchFn = options.fetchFn ?? fetch
   const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

   const res = await fetchFn(url, {
      headers: {
         accept: 'application/json',
         'user-agent': DEFAULT_USER_AGENT
      },
      signal: AbortSignal.timeout(timeoutMs)
   })

   const text = await readBoundedText(res, MAX_JSON_BYTES)
   if (!res.ok) return null

   const parsed: unknown = JSON.parse(text)
   return asRecord(parsed)
}

function isImageMagicBytes(buf: Buffer): boolean {
   if (buf.length < 4) return false
   // PNG: 89 50 4E 47
   if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true
   // JPEG: FF D8 FF
   if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true
   // WEBP: RIFF....WEBP
   if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
   ) {
      return true
   }
   return false
}

async function fetchImageBuffer(
   url: string,
   options: MirrorClientOptions = {}
): Promise<Buffer | null> {
   const fetchFn = options.fetchFn ?? fetch
   const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

   const res = await fetchFn(url, {
      headers: { 'user-agent': DEFAULT_USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs)
   })
   if (!res.ok) return null

   const contentType = res.headers.get('content-type')?.toLowerCase() ?? ''
   if (!contentType.startsWith('image/')) return null

   const declared = res.headers.get('content-length')
   if (declared) {
      const len = Number.parseInt(declared, 10)
      if (Number.isFinite(len) && len > MAX_IMAGE_BYTES) return null
   }

   const buf = Buffer.from(await res.arrayBuffer())
   if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null
   return isImageMagicBytes(buf) ? buf : null
}

function extensionForMime(mime = 'image/png'): string {
   if (/jpe?g/i.test(mime)) return 'jpg'
   if (/webp/i.test(mime)) return 'webp'
   return 'png'
}

export function normalizeTmpfilesDownloadUrl(rawUrl: string): string | null {
   if (!isSafeHttpUrl(rawUrl)) return null
   const parsed = new URL(rawUrl.trim())
   if (parsed.hostname.toLowerCase() !== 'tmpfiles.org') return parsed.toString()
   if (parsed.pathname.startsWith('/dl/')) return parsed.toString()
   parsed.pathname = `/dl${parsed.pathname.startsWith('/') ? '' : '/'}${parsed.pathname}`
   return parsed.toString()
}

export async function uploadTempImage(
   buffer: Buffer,
   options: MirrorClientOptions & { mime?: string } = {}
): Promise<string | null> {
   const fetchFn = options.fetchFn ?? fetch
   const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
   const mime = options.mime || 'image/png'
   const filename = `image.${extensionForMime(mime)}`

   try {
      const fd = new FormData()
      fd.append('reqtype', 'fileupload')
      fd.append('fileToUpload', new Blob([new Uint8Array(buffer)], { type: mime }), filename)
      const res = await fetchFn(CATBOX_UPLOAD_URL, {
         method: 'POST',
         headers: { 'user-agent': DEFAULT_USER_AGENT },
         body: fd,
         signal: AbortSignal.timeout(timeoutMs)
      })
      if (res.ok) {
         const urlText = (await readBoundedText(res, MAX_JSON_BYTES)).trim()
         if (isSafeHttpUrl(urlText)) return urlText
      }
   } catch {
      // Fall back to tmpfiles.org when catbox.moe is unavailable.
   }

   try {
      const fd = new FormData()
      fd.append('file', new Blob([new Uint8Array(buffer)], { type: mime }), filename)
      const res = await fetchFn(TMPFILES_UPLOAD_URL, {
         method: 'POST',
         headers: { 'user-agent': DEFAULT_USER_AGENT },
         body: fd,
         signal: AbortSignal.timeout(timeoutMs)
      })
      if (!res.ok) return null
      const payload = asRecord(JSON.parse(await readBoundedText(res, MAX_JSON_BYTES)))
      const data = asRecord(payload?.data)
      const rawUrl = readString(data?.url)
      return rawUrl ? normalizeTmpfilesDownloadUrl(rawUrl) : null
   } catch {
      return null
   }
}

export async function shortenPublicUrl(
   url: string,
   options: MirrorClientOptions = {}
): Promise<string> {
   const fetchFn = options.fetchFn ?? fetch
   const timeoutMs = options.timeoutMs ?? 10_000

   try {
      const target = `${TINYURL_API_URL}?url=${encodeURIComponent(url)}`
      const res = await fetchFn(target, {
         headers: { 'user-agent': DEFAULT_USER_AGENT },
         signal: AbortSignal.timeout(timeoutMs)
      })
      if (!res.ok) return url
      const shortened = (await readBoundedText(res, 2048)).trim()
      return isSafeHttpUrl(shortened) ? shortened : url
   } catch {
      return url
   }
}

export async function fetchMirrorMediafire(
   url: string,
   options: MirrorClientOptions & { infapisBaseUrl?: string; davidcyrilBaseUrl?: string } = {}
): Promise<MirrorMediafireData | null> {
   const target = encodeURIComponent(url.trim())

   try {
      const infBase = resolveBaseUrl(options.infapisBaseUrl, 'INFAPIS_API_ENDPOINT', DEFAULT_INFAPIS_BASE_URL)
      const json = await fetchJsonRecord(`${infBase}/api/downloader/mediafire?url=${target}`, options)
      const result = asRecord(json?.result)
      const dlUrl = normalizeMediaUrl(result?.download_url)
      if (json?.status !== false && dlUrl) {
         const title = readString(result?.file_name) || 'file'
         const ext = path.posix.extname(title).replace(/^\./, '').toLowerCase()
         return {
            title,
            size: readString(result?.file_size) || '0 MB',
            extension: ext || '-',
            mime: readString(result?.file_type) || '-',
            url: dlUrl
         }
      }
   } catch {
      // Fall back to David Cyril when InfApis fails.
   }

   try {
      const dcBase = resolveBaseUrl(
         options.davidcyrilBaseUrl,
         'DAVIDCYRIL_API_ENDPOINT',
         DEFAULT_DAVIDCYRIL_BASE_URL
      )
      const json = await fetchJsonRecord(`${dcBase}/mediafire?url=${target}`, options)
      const dlUrl = normalizeMediaUrl(json?.downloadLink)
      if (dlUrl) {
         const rawName = readString(json?.fileName) || 'file'
         const pathExt = path.posix.extname(new URL(dlUrl).pathname).replace(/^\./, '').toLowerCase()
         const nameExt = path.posix.extname(rawName).replace(/^\./, '').toLowerCase()
         const extension = nameExt || pathExt || '-'
         const title = nameExt || !pathExt ? rawName : `${rawName}.${pathExt}`
         return {
            title,
            size: readString(json?.size) || '0 MB',
            extension,
            mime: readString(json?.mimeType) || '-',
            url: dlUrl
         }
      }
   } catch {
      // Both mirrors failed.
   }

   return null
}

export async function fetchMirrorRemoveBg(
   imageUrl: string,
   options: MirrorClientOptions & { lynxBaseUrl?: string; davidcyrilBaseUrl?: string } = {}
): Promise<Buffer | null> {
   const encodedUrl = encodeURIComponent(imageUrl.trim())

   try {
      const lynxBase = resolveBaseUrl(options.lynxBaseUrl, 'LYNXAPIS_API_ENDPOINT', DEFAULT_LYNXAPIS_BASE_URL)
      const buf = await fetchImageBuffer(`${lynxBase}/api/image/remove-bg?url=${encodedUrl}`, options)
      if (buf) return buf
   } catch {
      // Fall back to David Cyril when LynxApis remove-bg fails.
   }

   try {
      const dcBase = resolveBaseUrl(
         options.davidcyrilBaseUrl,
         'DAVIDCYRIL_API_ENDPOINT',
         DEFAULT_DAVIDCYRIL_BASE_URL
      )
      return await fetchImageBuffer(`${dcBase}/removebg?url=${encodedUrl}`, options)
   } catch {
      return null
   }
}

export async function fetchMirrorUpscale(
   imageUrl: string,
   options: MirrorClientOptions & { lynxBaseUrl?: string } = {}
): Promise<string | null> {
   const lynxBase = resolveBaseUrl(options.lynxBaseUrl, 'LYNXAPIS_API_ENDPOINT', DEFAULT_LYNXAPIS_BASE_URL)
   const encodedUrl = encodeURIComponent(imageUrl.trim())

   try {
      const enhancer = await fetchJsonRecord(`${lynxBase}/api/image/enhancer?url=${encodedUrl}`, options)
      const enhancerResult = asRecord(enhancer?.result)
      const enhancerUrl = normalizeMediaUrl(enhancerResult?.url)
      if (enhancer?.status !== false && enhancerUrl) return enhancerUrl
   } catch {
      // Fall back to upscaler-net when enhancer times out or fails.
   }

   try {
      const upscaler = await fetchJsonRecord(`${lynxBase}/api/image/upscaler-net?url=${encodedUrl}`, options)
      const upscalerResult = asRecord(upscaler?.result)
      const upscalerUrl = normalizeMediaUrl(upscalerResult?.download_url)
      if (upscaler?.status !== false && upscalerUrl) return upscalerUrl
   } catch {
      // Both upscale mirrors failed.
   }

   return null
}

export async function fetchMirrorOcr(
   buffer: Buffer,
   options: MirrorClientOptions & { mime?: string; apiKey?: string; endpoint?: string } = {}
): Promise<string | null> {
   const fetchFn = options.fetchFn ?? fetch
   const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
   const endpoint = options.endpoint ?? DEFAULT_OCR_SPACE_URL
   const apiKey = (options.apiKey ?? process.env.OCR_SPACE_API_KEY ?? DEFAULT_OCR_SPACE_KEY).trim() || DEFAULT_OCR_SPACE_KEY
   const mime = options.mime || 'image/png'

   const fd = new FormData()
   fd.append('apikey', apiKey)
   fd.append('language', 'eng')
   fd.append('OCREngine', '2')
   fd.append('file', new Blob([new Uint8Array(buffer)], { type: mime }), `ocr.${extensionForMime(mime)}`)

   const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'user-agent': DEFAULT_USER_AGENT },
      body: fd,
      signal: AbortSignal.timeout(timeoutMs)
   })

   const text = await readBoundedText(res, MAX_JSON_BYTES)
   if (!res.ok) return null

   const payload = asRecord(JSON.parse(text))
   if (!payload || payload.IsErroredOnProcessing === true) return null

   const parsedResults = Array.isArray(payload.ParsedResults) ? payload.ParsedResults : []
   const lines = parsedResults
      .map((entry) => readString(asRecord(entry)?.ParsedText))
      .filter(Boolean)

   return lines.length ? lines.join('\n\n') : ''
}

function collectMediaItemsFromUnknown(source: unknown, items: SiputzxMediaItem[], seen: Set<string>): void {
   if (typeof source === 'string') {
      const url = normalizeMediaUrl(source)
      if (url && !seen.has(url)) {
         seen.add(url)
         items.push({ url, type: /\.mp4(?:\?|$)/i.test(url) ? 'video' : 'image' })
      }
      return
   }

   if (Array.isArray(source)) {
      for (const entry of source) collectMediaItemsFromUnknown(entry, items, seen)
      return
   }

   const record = asRecord(source)
   if (!record) return
   if (record.external === true || record.isConverterUI === true) return

   const url = normalizeMediaUrl(record.url ?? record.download_url ?? record.videoUrl ?? record.imageUrl)
   if (url && !seen.has(url)) {
      const typeHint = `${readString(record.type)} ${readString(record.ext)}`.toLowerCase()
      if (!typeHint.includes('audio') && !typeHint.includes('subs') && !typeHint.includes('srt')) {
         seen.add(url)
         const isVideo = typeHint.includes('mp4') || typeHint.includes('video') || /\.mp4(?:\?|$)/i.test(url)
         items.push({ url, type: isVideo ? 'video' : 'image' })
      }
   }

   for (const key of ['formats', 'media', 'items', 'result', 'data', 'url']) {
      if (record[key] !== undefined && typeof record[key] === 'object') {
         collectMediaItemsFromUnknown(record[key], items, seen)
      }
   }
}

export async function fetchMirrorInstagramStory(
   url: string,
   options: MirrorClientOptions & { siputzxBaseUrl?: string; lynxBaseUrl?: string } = {}
): Promise<SiputzxMediaItem[]> {
   const siputzxBase = resolveBaseUrl(options.siputzxBaseUrl, 'SIPUTZX_API_ENDPOINT', 'https://api.siputzx.my.id')
   const lynxBase = resolveBaseUrl(options.lynxBaseUrl, 'LYNXAPIS_API_ENDPOINT', DEFAULT_LYNXAPIS_BASE_URL)
   const encodedUrl = encodeURIComponent(url.trim())

   const candidates = [
      `${siputzxBase}/api/d/9xbuddy?url=${encodedUrl}`,
      `${siputzxBase}/api/d/fastdl?url=${encodedUrl}`,
      `${siputzxBase}/api/d/sssinstagram?url=${encodedUrl}`,
      `${siputzxBase}/api/d/igram?url=${encodedUrl}`,
      `${lynxBase}/api/downloader/ig-dl?url=${encodedUrl}`
   ]

   const mirrorOptions: MirrorClientOptions = {
      ...options,
      timeoutMs: options.timeoutMs ?? IG_STORY_MIRROR_TIMEOUT_MS
   }

   for (const endpoint of candidates) {
      try {
         const payload = await fetchJsonRecord(endpoint, mirrorOptions)
         if (!payload || payload.status === false) continue

         const items: SiputzxMediaItem[] = []
         const seen = new Set<string>()
         collectMediaItemsFromUnknown(payload.result ?? payload.data, items, seen)
         if (items.length > 0) return items
      } catch {
         // Try next keyless mirror when a story scraper fails or times out.
      }
   }

   return []
}
