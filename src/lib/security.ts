import dns from 'node:dns/promises'
import net from 'node:net'
import path from 'node:path'

const DEFAULT_PATTERN_CACHE_LIMIT = 256
const patternCache = new Map<string, RegExp>()

const BLOCKED_HOSTNAMES = new Set([
   'localhost',
   'localhost.localdomain',
   'metadata.google.internal',
   'metadata'
])

function ipv4ToInt(ip: string): number {
   const parts = ip.split('.').map(Number)
   return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
}

function isPrivateIpv4(ip: string): boolean {
   const addr = ipv4ToInt(ip)
   const ranges: Array<[number, number]> = [
      [0x00000000, 0x00ffffff], // 0.0.0.0/8 ("this" network)
      [0x0a000000, 0x0affffff], // 10.0.0.0/8 (RFC 1918)
      [0x64400000, 0x647fffff], // 100.64.0.0/10 (CGNAT)
      [0x7f000000, 0x7fffffff], // 127.0.0.0/8 (loopback)
      [0xa9fe0000, 0xa9feffff], // 169.254.0.0/16 (link-local / cloud metadata)
      [0xac100000, 0xac1fffff], // 172.16.0.0/12 (RFC 1918)
      [0xc0000000, 0xc00000ff], // 192.0.0.0/24 (IETF protocol assignments)
      [0xc0000200, 0xc00002ff], // 192.0.2.0/24 (TEST-NET-1)
      [0xc0a80000, 0xc0a8ffff], // 192.168.0.0/16 (RFC 1918)
      [0xc6120000, 0xc613ffff], // 198.18.0.0/15 (benchmarking)
      [0xe0000000, 0xffffffff]  // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
   ]
   return ranges.some(([start, end]) => addr >= start && addr <= end)
}

function isPrivateIpv6(rawIp: string): boolean {
   const ip = rawIp.toLowerCase().split('%')[0]
   if (ip === '::' || ip === '::1') return true

   if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7)
      if (net.isIPv4(mapped)) return isPrivateIpv4(mapped)
      const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
      if (hexMatch) {
         const hi = parseInt(hexMatch[1], 16)
         const lo = parseInt(hexMatch[2], 16)
         const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
         return isPrivateIpv4(v4)
      }
   }

   const firstSegment = parseInt(ip.split(':')[0] || '0', 16)
   if ((firstSegment & 0xfe00) === 0xfc00) return true // fc00::/7 unique local
   if ((firstSegment & 0xffc0) === 0xfe80) return true // fe80::/10 link-local
   if ((firstSegment & 0xff00) === 0xff00) return true // ff00::/8 multicast
   return false
}

export function isPublicIp(ip: string): boolean {
   const version = net.isIP(ip)
   if (version === 4) return !isPrivateIpv4(ip)
   if (version === 6) return !isPrivateIpv6(ip)
   return false
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
   let parsed: URL
   try {
      parsed = new URL(rawUrl.trim())
   } catch {
      throw new Error('Invalid URL format.')
   }

   if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Only HTTP and HTTPS protocols are allowed.')
   }

   if (parsed.username || parsed.password) {
      throw new Error('URLs with embedded credentials are not allowed.')
   }

   const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase()
   if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
      throw new Error('Target host is not allowed.')
   }

   if (net.isIP(hostname) !== 0) {
      if (!isPublicIp(hostname)) {
         throw new Error('Access to private or loopback IP addresses is blocked.')
      }
      return parsed
   }

   const resolved = await dns.lookup(hostname, { all: true })
   if (!resolved.length) {
      throw new Error('Failed to resolve target hostname.')
   }

   for (const record of resolved) {
      if (!isPublicIp(record.address)) {
         throw new Error('Target hostname resolved to a private or non-public IP address.')
      }
   }

   return parsed
}

export function escapeRegex(value: string): string {
   return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function compileWordListRegex(words: readonly string[], cacheLimit = DEFAULT_PATTERN_CACHE_LIMIT): RegExp | null {
   const normalized: string[] = []
   const seen = new Set<string>()
   for (const word of words) {
      const trimmed = typeof word === 'string' ? word.trim() : ''
      if (!trimmed) continue
      const key = trimmed.toLowerCase()
      if (!seen.has(key)) {
         seen.add(key)
         normalized.push(trimmed)
      }
   }

   if (!normalized.length) return null

   const cacheKey = normalized.join('\u0000')
   const cached = patternCache.get(cacheKey)
   if (cached) {
      patternCache.delete(cacheKey)
      patternCache.set(cacheKey, cached)
      return cached
   }

   const limit = Math.max(1, Number(process.env.PATTERN_CACHE_LIMIT) || cacheLimit)
   if (patternCache.size >= limit) {
      const oldestKey = patternCache.keys().next().value
      if (oldestKey !== undefined) patternCache.delete(oldestKey)
   }

   const compiled = new RegExp(`\\b(${normalized.map(escapeRegex).join('|')})\\b`, 'i')
   patternCache.set(cacheKey, compiled)
   return compiled
}

export function sanitizeFilename(name: string, fallback = 'file'): string {
   const cleaned = name.replace(/\0/g, '')
   const base = path.posix.basename(cleaned.replace(/\\/g, '/'))
   const safe = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '')
   return safe || fallback
}

export function isAuthorizedOwner(
   sender: string | undefined,
   participant: string | undefined,
   owners: readonly string[],
   isValidPhone: (phone: string) => boolean
): boolean {
   if (!sender && !participant) return false

   for (const raw of owners) {
      const ownerId = String(raw || '').trim()
      if (!ownerId) continue

      const expected = ownerId.includes('@')
         ? ownerId
         : isValidPhone(ownerId)
            ? `${ownerId}@s.whatsapp.net`
            : `${ownerId}@lid`

      if ((sender && sender === expected) || (participant && participant === expected)) {
         return true
      }
   }

   return false
}

export function truncateOutput(text: string, maxChars = 15000): string {
   if (text.length <= maxChars) return text
   return `${text.slice(0, maxChars)}\n\n...[truncated]`
}
