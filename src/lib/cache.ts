export interface BoundedTtlMapOptions {
   maxSize: number
   ttlMs: number
}

interface CacheEntry<V> {
   value: V
   timeout: NodeJS.Timeout
}

export class BoundedTtlMap<K, V> {
   private readonly entries = new Map<K, CacheEntry<V>>()
   private readonly maxSize: number
   private readonly ttlMs: number

   constructor(options: BoundedTtlMapOptions) {
      this.maxSize = Math.max(1, options.maxSize)
      this.ttlMs = Math.max(1, options.ttlMs)
   }

   get size(): number {
      return this.entries.size
   }

   has(key: K): boolean {
      return this.entries.has(key)
   }

   get(key: K): V | undefined {
      return this.entries.get(key)?.value
   }

   set(key: K, value: V, customTtlMs?: number): this {
      this.delete(key)

      while (this.entries.size >= this.maxSize) {
         const oldestKey = this.entries.keys().next().value
         if (oldestKey === undefined) break
         this.delete(oldestKey)
      }

      const timeout = setTimeout(() => {
         this.entries.delete(key)
      }, customTtlMs ?? this.ttlMs)
      // Allow process shutdown without waiting for expiring suggestion entries.
      timeout.unref()

      this.entries.set(key, { value, timeout })
      return this
   }

   delete(key: K): boolean {
      const existing = this.entries.get(key)
      if (!existing) return false
      clearTimeout(existing.timeout)
      return this.entries.delete(key)
   }

   clear(): void {
      for (const entry of this.entries.values()) {
         clearTimeout(entry.timeout)
      }
      this.entries.clear()
   }

   dispose(): void {
      this.clear()
   }
}
