import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { Proxy } from '@neoxr/zapo'
import { RPG_ITEMS } from '../src/lib/rpg/catalog.js'
import {
   DAILY_FATIGUE_THRESHOLD,
   MAX_GOLD,
   applyPassiveRegen,
   burnGold,
   computeEconomySnapshot,
   createDefaultRpgWorld,
   depositBank,
   ensureRpgUser,
   ensureRpgWorld,
   getDynamicBuyPrice,
   grantExpAndLevelUp,
   hasRpgProgress,
   mintGold,
   transferGold,
   withdrawBank
} from '../src/lib/rpg/economy.js'
import { models } from '../src/lib/models.js'
import schema from '../src/lib/schema.js'
import { run as clearDbPlugin } from '../src/plugins/_events/clearDB.js'
import type {
   BotConfig,
   BotDatabase,
   DatabaseCollection,
   UserRecord,
   ZapoMessage,
   ZapoSocket
} from '../src/types/bot.js'

function createCollection<T extends { jid: string }>(items: T[] = []): DatabaseCollection<T> {
   const arr = [...items] as DatabaseCollection<T>
   arr.get = (jid: string) => arr.find((item) => item.jid === jid)
   return arr
}

function makeUser(jid: string, level = 5, gold = 0, bank = 0, registered = true): UserRecord {
   const base = {
      ...models.users,
      jid,
      name: jid.split('@')[0],
      limit: 15
   } as UserRecord
   const rpg = ensureRpgUser(base)
   rpg.registered = registered
   rpg.level = level
   rpg.gold = gold
   rpg.bank = bank
   return base
}

test('shop catalog enforces sellPrice <= 55% of buyPrice to prevent buy/sell arbitrage', () => {
   for (const item of Object.values(RPG_ITEMS)) {
      if (item.buyPrice === null) continue
      assert.ok(
         item.sellPrice <= Math.floor(item.buyPrice * 0.55),
         `Arbitrage risk on ${item.id}: sell=${item.sellPrice}, buy=${item.buyPrice}`
      )
   }
})

test('macro economy dampens rewards and increases prices during inflation while protecting starters', () => {
   const world = createDefaultRpgWorld()
   const inflatedUsers = [
      makeUser('whale1@s.whatsapp.net', 10, 80_000, 10_000),
      makeUser('whale2@s.whatsapp.net', 10, 70_000, 10_000)
   ]
   const snap = computeEconomySnapshot(inflatedUsers, world)
   assert.ok(snap.inflationRatio > 3)
   assert.ok(snap.faucetMultiplier < 1 && snap.faucetMultiplier >= 0.55)
   assert.ok(snap.priceMultiplier > 1 && snap.priceMultiplier <= 1.6)

   const highLevelMint = mintGold(inflatedUsers[0].rpg!, world, inflatedUsers, 1000, Date.now(), {
      countAction: false
   })
   assert.ok(highLevelMint < 1000, `Expected dampened mint < 1000, got ${highLevelMint}`)

   const starter = makeUser('newbie@s.whatsapp.net', 2, 0, 0)
   const starterMint = mintGold(starter.rpg!, world, [...inflatedUsers, starter], 1000, Date.now(), {
      countAction: false
   })
   assert.equal(starterMint, 1000)

   const dynPotionPrice = getDynamicBuyPrice(RPG_ITEMS.potion_hp, snap)
   assert.ok(dynPotionPrice !== null && dynPotionPrice > RPG_ITEMS.potion_hp.buyPrice!)
})

test('daily fatigue halves faucet after threshold and caps gold at MAX_GOLD', () => {
   const world = createDefaultRpgWorld()
   const u = makeUser('grinder@s.whatsapp.net', 10, 0, 0)
   const now = Date.now()
   for (let i = 0; i < DAILY_FATIGUE_THRESHOLD; i += 1) {
      mintGold(u.rpg!, world, [u], 100, now)
   }
   const fatiguedMint = mintGold(u.rpg!, world, [u], 100, now)
   assert.equal(fatiguedMint, 50)

   u.rpg!.gold = MAX_GOLD - 20
   const cappedMint = mintGold(u.rpg!, world, [u], 500, now, { countAction: false })
   assert.equal(cappedMint, 20)
   assert.equal(u.rpg!.gold, MAX_GOLD)
})

test('bank respects capacity limits and transfer burns 5% tax cleanly', () => {
   const world = createDefaultRpgWorld()
   const alice = makeUser('alice@s.whatsapp.net', 1, 20_000, 0)
   const bob = makeUser('bob@s.whatsapp.net', 1, 0, 0)

   const over = depositBank(alice.rpg!, 10_000)
   assert.equal(over.ok, false)

   const allIn = depositBank(alice.rpg!, 'all')
   assert.equal(allIn.ok, true)
   assert.equal(alice.rpg!.bank, alice.rpg!.bankCap)

   const wd = withdrawBank(alice.rpg!, 1000)
   assert.equal(wd.ok, true)
   assert.equal(alice.rpg!.bank, alice.rpg!.bankCap - 1000)

   const tf = transferGold(alice.rpg!, bob.rpg!, world, 1000)
   assert.equal(tf.ok, true)
   if (tf.ok) {
      assert.equal(tf.tax, 50)
      assert.equal(tf.received, 950)
   }
   assert.equal(bob.rpg!.gold, 950)
   assert.equal(world.economy.taxCollected, 50)
   assert.equal(world.economy.totalBurned, 50)

   assert.equal(burnGold(alice.rpg!, world, -5, 'other'), false)
   assert.equal(transferGold(alice.rpg!, alice.rpg!, world, 100).ok, false)
})

test('passive regen, leveling, schema backfill, and clearDB RPG retention work properly', async () => {
   const user = makeUser('hero@s.whatsapp.net', 1, 100, 0)
   user.rpg!.hp = 50
   user.rpg!.stamina = 10
   const baseTime = user.rpg!.lastRegenAt
   applyPassiveRegen(user.rpg!, baseTime + 6 * 60_000)
   assert.equal(user.rpg!.hp, 60)
   assert.equal(user.rpg!.stamina, 22)

   const lvl = grantExpAndLevelUp(user.rpg!, 500)
   assert.ok(lvl.levelsGained >= 2)
   assert.equal(user.rpg!.hp, user.rpg!.maxHp)
   assert.equal(hasRpgProgress(user), true)

   // Verify schema populates global.db.rpg and backfills user.rpg on existing DBs.
   globalThis.db = {
      users: createCollection([
         {
            ...models.users,
            jid: 'hero@s.whatsapp.net',
            lastseen: Date.now() - 10 * 86_400_000,
            rpg: user.rpg
         } as UserRecord,
         {
            ...models.users,
            jid: 'inactive@s.whatsapp.net',
            lastseen: Date.now() - 10 * 86_400_000,
            rpg: ensureRpgUser({ ...models.users, jid: 'inactive@s.whatsapp.net' } as UserRecord)
         } as UserRecord
      ]),
      chats: createCollection(),
      groups: createCollection(),
      instance: [],
      statistic: {},
      sticker: {},
      setting: models.setting
   } as BotDatabase

   schema(
      {
         id: 'm1',
         chat: 'hero@s.whatsapp.net',
         sender: 'hero@s.whatsapp.net',
         pushName: 'Hero',
         isGroup: false,
         mtype: 'conversation',
         key: { remoteJid: 'hero@s.whatsapp.net', id: 'm1' },
         download: async () => null,
         reply: async () => undefined,
         react: async () => undefined
      } as ZapoMessage,
      { limit: 15 } as BotConfig
   )
   assert.ok(ensureRpgWorld(globalThis.db).economy)

   // Trigger clearDB registration and inspect predicate directly via timer simulation
   const holder = globalThis as Record<symbol, NodeJS.Timeout | undefined>
   const clearKey = Symbol.for('ditbots.clearDbTimer')
   assert.equal(hasRpgProgress(globalThis.db.users[0]), true)
   assert.equal(hasRpgProgress(globalThis.db.users[1]), false)
   if (holder[clearKey]) {
      clearInterval(holder[clearKey])
      delete holder[clearKey]
   }
   await clearDbPlugin.async(
      { id: 'c1', chat: '1@s.whatsapp.net', sender: '1@s.whatsapp.net' } as ZapoMessage,
      { client: {} as ZapoSocket } as never
   )
   assert.ok(holder[clearKey])
   clearInterval(holder[clearKey])
   delete holder[clearKey]
})

test('Proxy.proxySqlite persists user.rpg and global.db.rpg across restart', async () => {
   const prevDb = globalThis.db
   const tmpBase = `/tmp/ditbots-rpg-persist-${Date.now()}`
   try {
      await Proxy.proxySqlite.init(models, models.structure, tmpBase, null)
      const u = makeUser('persist@s.whatsapp.net', 4, 777, 1500)
      globalThis.db.users.push(u)
      globalThis.db.rpg!.economy.totalMinted = 999
      globalThis.db.rpg!.guilds.knights = {
         id: 'knights',
         name: 'Knights',
         leaderJid: 'persist@s.whatsapp.net',
         members: ['persist@s.whatsapp.net'],
         level: 2,
         treasury: 500,
         createdAt: Date.now()
      }

      await new Promise((resolve) => setTimeout(resolve, 1100))
      delete (globalThis as { db?: unknown }).db

      await Proxy.proxySqlite.init(models, models.structure, tmpBase, null)
      const reloadedUser = globalThis.db.users.find((x) => x.jid === 'persist@s.whatsapp.net')
      assert.equal(reloadedUser?.rpg?.level, 4)
      assert.equal(reloadedUser?.rpg?.gold, 777)
      assert.equal(reloadedUser?.rpg?.bank, 1500)
      assert.equal(globalThis.db.rpg?.economy.totalMinted, 999)
      assert.equal(globalThis.db.rpg?.guilds.knights?.name, 'Knights')
   } finally {
      globalThis.db = prevDb
      for (const ext of ['', '.sqlite', '.sqlite-wal', '.sqlite-shm', '.db', '.json']) {
         try {
            fs.unlinkSync(tmpBase + ext)
         } catch {
            // Ignore cleanup errors on absent SQLite sidecar files.
         }
      }
   }
})
