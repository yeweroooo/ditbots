import assert from 'node:assert/strict'
import test from 'node:test'
import { BoundedTtlMap } from '../src/lib/cache.js'

test('BoundedTtlMap enforces maxSize eviction in insertion order', () => {
   const cache = new BoundedTtlMap<string, number>({ maxSize: 2, ttlMs: 10_000 })
   try {
      cache.set('a', 1)
      cache.set('b', 2)
      cache.set('c', 3)

      assert.equal(cache.size, 2)
      assert.equal(cache.has('a'), false)
      assert.equal(cache.get('b'), 2)
      assert.equal(cache.get('c'), 3)
   } finally {
      cache.dispose()
   }
})

test('BoundedTtlMap expires entries after ttlMs and clears on delete/dispose', async () => {
   const cache = new BoundedTtlMap<string, string>({ maxSize: 10, ttlMs: 30 })
   try {
      cache.set('k1', 'v1')
      assert.equal(cache.get('k1'), 'v1')

      cache.set('k2', 'v2', 1000)
      assert.equal(cache.delete('k2'), true)
      assert.equal(cache.get('k2'), undefined)

      await new Promise((resolve) => setTimeout(resolve, 60))
      assert.equal(cache.has('k1'), false)
      assert.equal(cache.size, 0)
   } finally {
      cache.dispose()
   }
})
