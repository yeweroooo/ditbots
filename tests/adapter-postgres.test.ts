import assert from 'node:assert/strict'
import test from 'node:test'
import { Proxy } from '@neoxr/zapo'
import type { SystemAdapter } from '../src/types/bot.js'

async function loadAdapterIsolated(databaseUrl: string | undefined, tag: string): Promise<SystemAdapter> {
   const previous = process.env.DATABASE_URL
   if (databaseUrl === undefined) {
      delete process.env.DATABASE_URL
   } else {
      process.env.DATABASE_URL = databaseUrl
   }

   try {
      const moduleUrl = new URL(`../src/lib/adapter.js?case=${encodeURIComponent(tag)}`, import.meta.url).href
      const loaded = (await import(moduleUrl)) as { default: SystemAdapter }
      return loaded.default
   } finally {
      if (previous === undefined) {
         delete process.env.DATABASE_URL
      } else {
         process.env.DATABASE_URL = previous
      }
   }
}

test('adapter selects PostgreSQL proxy when DATABASE_URL is a postgresql URI', async () => {
   const pgAdapter = await loadAdapterIsolated(
      'postgresql://user:pass@localhost:5432/ditbots?sslmode=verify-full',
      'postgres'
   )
   assert.equal(pgAdapter.name, 'PostgreSQL')
   assert.equal(pgAdapter.proxy, Proxy.proxyPgSql)
})

test('adapter falls back to SQLite proxy when DATABASE_URL is unset or empty', async () => {
   const unsetAdapter = await loadAdapterIsolated(undefined, 'sqlite-unset')
   assert.equal(unsetAdapter.name, 'SQLite')
   assert.equal(unsetAdapter.proxy, Proxy.proxySqlite)

   const emptyAdapter = await loadAdapterIsolated('', 'sqlite-empty')
   assert.equal(emptyAdapter.name, 'SQLite')
   assert.equal(emptyAdapter.proxy, Proxy.proxySqlite)
})
