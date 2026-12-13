import { BoundedTtlMap } from './cache.js'
import type { ZapoSocket } from '../types/bot.js'

export const MUTE_FOREVER_TIMESTAMP_MS = Date.UTC(9999, 0, 1)

export interface AutoArchiveOptions {
   ttlMs?: number
   retryBackoffMs?: number
   maxCacheSize?: number
   maxQueueSize?: number
   delayMs?: number
   debug?: boolean
}

export function isArchivableChatJid(jid: string | null | undefined): boolean {
   if (typeof jid !== 'string') return false
   const trimmed = jid.trim()
   if (!trimmed) return false
   if (trimmed === 'status@broadcast' || trimmed.endsWith('@broadcast') || trimmed.endsWith('@newsletter')) {
      return false
   }
   return trimmed.endsWith('@s.whatsapp.net') || trimmed.endsWith('@lid') || trimmed.endsWith('@g.us')
}

export class AutoArchiveManager {
   private readonly getSocket: () => ZapoSocket | null
   private readonly maxQueueSize: number
   private readonly delayMs: number
   private readonly debug: boolean
   private readonly archivedCache: BoundedTtlMap<string, number>
   private readonly failedCache: BoundedTtlMap<string, number>
   private readonly pendingQueue: string[] = []
   private readonly queuedSet = new Set<string>()
   private drainPromise: Promise<void> | null = null
   private inFlightJid: string | null = null
   private waitTimer: NodeJS.Timeout | null = null
   private waitResolve: (() => void) | null = null
   private disposed = false

   constructor(getSocket: () => ZapoSocket | null, options: AutoArchiveOptions = {}) {
      const ttlMs = options.ttlMs ?? 6 * 60 * 60_000
      const retryBackoffMs = options.retryBackoffMs ?? 5 * 60_000
      const maxCacheSize = options.maxCacheSize ?? 5000

      this.getSocket = getSocket
      this.maxQueueSize = Math.max(1, options.maxQueueSize ?? 500)
      this.delayMs = Math.max(0, options.delayMs ?? 400)
      this.debug = Boolean(options.debug)
      this.archivedCache = new BoundedTtlMap<string, number>({ maxSize: maxCacheSize, ttlMs })
      this.failedCache = new BoundedTtlMap<string, number>({ maxSize: maxCacheSize, ttlMs: retryBackoffMs })
   }

   schedule(chatJid: string | null | undefined): boolean {
      if (this.disposed || !isArchivableChatJid(chatJid)) return false
      const jid = chatJid!.trim()
      if (
         this.inFlightJid === jid ||
         this.archivedCache.has(jid) ||
         this.failedCache.has(jid) ||
         this.queuedSet.has(jid)
      ) {
         return false
      }
      if (this.pendingQueue.length >= this.maxQueueSize) return false

      this.pendingQueue.push(jid)
      this.queuedSet.add(jid)
      if (!this.drainPromise) {
         this.drainPromise = this.drain().finally(() => {
            this.drainPromise = null
         })
      }
      return true
   }

   flush(): Promise<void> {
      return this.drainPromise ?? Promise.resolve()
   }

   private waitBetween(): Promise<void> {
      if (this.delayMs <= 0 || this.disposed) return Promise.resolve()
      return new Promise<void>((resolve) => {
         this.waitResolve = resolve
         const timer = setTimeout(() => {
            this.waitTimer = null
            this.waitResolve = null
            resolve()
         }, this.delayMs)
         timer.unref?.()
         this.waitTimer = timer
      })
   }

   private async drain(): Promise<void> {
      while (!this.disposed && this.pendingQueue.length > 0) {
         const jid = this.pendingQueue.shift()!
         this.queuedSet.delete(jid)
         this.inFlightJid = jid

         const chat = this.getSocket()?.chat
         if (typeof chat?.setChatArchive !== 'function') {
            this.inFlightJid = null
            this.failedCache.set(jid, Date.now())
            continue
         }

         try {
            await chat.setChatArchive(jid, true)
            if (typeof chat.setChatMute === 'function') {
               try {
                  await chat.setChatMute(jid, true, MUTE_FOREVER_TIMESTAMP_MS)
               } catch (muteErr) {
                  if (this.debug) {
                     console.warn('[AUTO MUTE ERROR]:', jid, muteErr)
                  }
               }
            }
            this.archivedCache.set(jid, Date.now())
         } catch (err) {
            this.failedCache.set(jid, Date.now())
            if (this.debug) {
               console.warn('[AUTO ARCHIVE ERROR]:', jid, err)
            }
         } finally {
            this.inFlightJid = null
         }

         if (!this.disposed && this.pendingQueue.length > 0) {
            await this.waitBetween()
         }
      }
   }

   dispose(): void {
      this.disposed = true
      this.inFlightJid = null
      if (this.waitTimer) {
         clearTimeout(this.waitTimer)
         this.waitTimer = null
      }
      if (this.waitResolve) {
         const resolve = this.waitResolve
         this.waitResolve = null
         resolve()
      }
      this.pendingQueue.length = 0
      this.queuedSet.clear()
      this.archivedCache.dispose()
      this.failedCache.dispose()
   }
}
