import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { Utils } from '@neoxr/zapo'
import { models } from '../src/lib/models.js'
import {
   addInventoryItem,
   createDefaultRpgWorld,
   ensureRpgUser,
   getEffectiveStats
} from '../src/lib/rpg/economy.js'
import {
   acceptDuelChallenge,
   claimDaily,
   claimDailyQuest,
   clearPendingDuels,
   createDuelChallenge,
   declineDuelChallenge,
   registerHero,
   runAdventure,
   runBlacksmithRepair,
   runBlacksmithUpgrade,
   runCraft,
   runDungeon,
   runEquip,
   runGuildAction,
   runHeal,
   runHunt,
   runPetAction,
   runShopBuy,
   runShopSell,
   runUseItem,
   runWork,
   runWorldBossAttack
} from '../src/lib/rpg/engine.js'
import { run as rpgMainPlugin } from '../src/plugins/rpg/rpg.js'
import { run as rpgCombatPlugin } from '../src/plugins/rpg/combat.js'
import { run as rpgEconomyPlugin } from '../src/plugins/rpg/economy.js'
import { run as rpgSocialPlugin } from '../src/plugins/rpg/social.js'
import type {
   BotConfig,
   BotDatabase,
   DatabaseCollection,
   PluginContext,
   UserRecord,
   ZapoMessage,
   ZapoSocket
} from '../src/types/bot.js'

function createCollection<T extends { jid: string }>(items: T[] = []): DatabaseCollection<T> {
   const arr = [...items] as DatabaseCollection<T>
   arr.get = (jid: string) => arr.find((item) => item.jid === jid)
   return arr
}

function makeRpgUser(jid: string): UserRecord {
   const u = { ...models.users, jid, name: jid.split('@')[0], limit: 15 } as UserRecord
   const rpg = ensureRpgUser(u)
   registerHero(rpg, 'warrior', 1_000_000)
   return u
}

let prevDb: BotDatabase | undefined
let prevStatus: typeof globalThis.status | undefined
let prevFooter: string | undefined

beforeEach(() => {
   prevDb = globalThis.db
   prevStatus = globalThis.status
   prevFooter = globalThis.footer
   clearPendingDuels()
})

afterEach(() => {
   globalThis.db = prevDb as BotDatabase
   if (prevStatus === undefined) delete (globalThis as { status?: unknown }).status
   else globalThis.status = prevStatus
   if (prevFooter === undefined) delete (globalThis as { footer?: unknown }).footer
   else globalThis.footer = prevFooter
})

test('core RPG gameplay: hunt, adventure, work, daily, dungeon, craft, blacksmith, equip, heal', () => {
   const world = createDefaultRpgWorld(1_000_000)
   const u = makeRpgUser('hero@s.whatsapp.net')
   const rpg = u.rpg!
   const users = [u]
   const now = 2_000_000

   const work = runWork(rpg, world, users, now, () => 0.1)
   assert.equal(work.ok, true)

   const daily = claimDaily(rpg, world, users, now)
   assert.equal(daily.ok, true)
   assert.equal(claimDaily(rpg, world, users, now).ok, false)

   const hunt = runHunt(rpg, world, users, now, () => 0.2)
   assert.equal(hunt.ok, true)
   assert.equal(hunt.won, true)
   assert.ok((hunt.goldGained ?? 0) > 0)

   // Cooldown enforcement
   assert.equal(runHunt(rpg, world, users, now + 10_000, () => 0.2).ok, false)

   const adv = runAdventure(rpg, world, users, now, () => 0.1)
   assert.equal(adv.ok, true)
   assert.equal(adv.eventTitle, 'Reruntuhan Kuno')

   rpg.hp = rpg.maxHp
   rpg.stamina = rpg.maxStamina
   const dung = runDungeon(rpg, world, users, 'goblin_cave', now, () => 0.1)
   assert.equal(dung.ok, true)
   assert.equal(dung.won, true)
   assert.equal(rpg.dungeonsCleared, 1)

   // Craft + Equip + Upgrade + Repair
   addInventoryItem(rpg, 'wood', 10)
   addInventoryItem(rpg, 'iron_ore', 10)
   addInventoryItem(rpg, 'crystal', 5)
   rpg.gold = 5000
   rpg.level = 5

   const crafted = runCraft(rpg, world, 'iron_blade', now)
   assert.equal(crafted.ok, true)
   const equipped = runEquip(rpg, 'iron_blade')
   assert.equal(equipped.ok, true)
   assert.equal(rpg.equipment.weapon, 'iron_blade')

   const upgraded = runBlacksmithUpgrade(rpg, world, 'weapon', now)
   assert.equal(upgraded.ok, true)
   assert.equal(rpg.equipment.weaponUpgrade, 1)

   rpg.equipment.weaponDurability = 10
   const repaired = runBlacksmithRepair(rpg, world, users, now)
   assert.equal(repaired.ok, true)
   assert.ok(rpg.equipment.weaponDurability > 10)

   // Shop buy/sell + use + heal
   const bought = runShopBuy(rpg, world, users, 'potion_hp', 2, now)
   assert.equal(bought.ok, true)
   const sold = runShopSell(rpg, world, users, 'wood', 2, now)
   assert.equal(sold.ok, true)

   rpg.hp = 20
   assert.equal(runUseItem(rpg, 'potion_hp').ok, true)
   assert.equal(rpg.hp, 80)
   assert.equal(runHeal(rpg, world, users, now).ok, true)
   assert.equal(rpg.hp, Math.min(rpg.maxHp, 80 + 60))
})

test('full RPG systems: world boss raid, guilds, pets, quests, and PvP duel tax', () => {
   const now = 5_000_000
   const world = createDefaultRpgWorld(now)
   const alice = makeRpgUser('alice@s.whatsapp.net')
   const bob = makeRpgUser('bob@s.whatsapp.net')
   const users = [alice, bob]
   alice.rpg!.gold = 10_000
   alice.rpg!.level = 25
   alice.rpg!.maxHp = 600
   alice.rpg!.hp = 600
   bob.rpg!.gold = 5_000
   bob.rpg!.level = 15

   // Guild create + join + donate + prototype pollution block
   assert.equal(runGuildAction(alice.rpg!, world, alice.jid, 'create', '__proto__', now).ok, false)
   const gCreate = runGuildAction(alice.rpg!, world, alice.jid, 'create', 'Phoenix Order', now)
   assert.equal(gCreate.ok, true)
   assert.equal(runGuildAction(bob.rpg!, world, bob.jid, 'join', 'phoenix_order', now).ok, true)
   assert.equal(runGuildAction(alice.rpg!, world, alice.jid, 'donate', '2000', now).ok, true)
   assert.equal(world.guilds.phoenix_order.level, 2)
   assert.ok(getEffectiveStats(bob.rpg!, world).guildBonusPct > 0)

   // Pet adopt + feed + level up
   assert.equal(runPetAction(alice.rpg!, world, 'adopt', 'wolf', now).ok, true)
   addInventoryItem(alice.rpg!, 'pet_food', 3)
   assert.equal(runPetAction(alice.rpg!, world, 'feed', '', now).ok, true)

   // World boss raid until defeat
   const atk1 = runWorldBossAttack(bob.rpg!, world, users, bob.jid, now, () => 0.1)
   assert.equal(atk1.ok, true)
   world.worldBoss!.hp = 10
   const kill = runWorldBossAttack(alice.rpg!, world, users, alice.jid, now + 1000, () => 0.1)
   assert.equal(kill.ok, true)
   assert.equal(kill.defeated, true)
   assert.ok((kill.rewardGold ?? 0) > 0)

   // Daily quest progress & claim
   runHunt(alice.rpg!, world, users, now + 10_000, () => 0.1)
   runHunt(alice.rpg!, world, users, now + 80_000, () => 0.1)
   runHunt(alice.rpg!, world, users, now + 150_000, () => 0.1)
   const qClaim = claimDailyQuest(alice.rpg!, world, users, 1, now + 150_000)
   assert.equal(qClaim.ok, true)

   // PvP duel with 5% tax burned
   const duelReq = createDuelChallenge(alice.jid, bob.jid, 500, alice.rpg!, bob.rpg!, now)
   assert.equal(duelReq.ok, true)
   const burnedBefore = world.economy.totalBurned
   const duelRes = acceptDuelChallenge(
      bob.jid,
      (jid) => users.find((u) => u.jid === jid)?.rpg ?? null,
      world,
      now,
      () => 0.1
   )
   assert.equal(duelRes.ok, true)
   if (duelRes.ok) {
      assert.equal(duelRes.taxBurned, 50)
      assert.equal(world.economy.totalBurned - burnedBefore, 50)
   }

   createDuelChallenge(alice.jid, bob.jid, 100, alice.rpg!, bob.rpg!, now)
   assert.equal(declineDuelChallenge(bob.jid), true)
})

test('RPG plugins handle WhatsApp commands cleanly across rpg, combat, economy, and social', async () => {
   globalThis.status = {
      invalid: 'Invalid',
      wrong: 'Wrong',
      fail: 'Fail',
      error: 'Error',
      errorF: 'ErrorF',
      premium: 'Premium',
      auth: 'Auth',
      owner: 'Owner',
      group: 'Group',
      botAdmin: 'BotAdmin',
      admin: 'Admin',
      private: 'Private'
   }
   globalThis.footer = 'ditbots'

   const alice = { ...models.users, jid: 'alice@s.whatsapp.net', name: 'Alice', limit: 15 } as UserRecord
   const bob = makeRpgUser('bob@s.whatsapp.net')
   globalThis.db = {
      users: createCollection([alice, bob]),
      chats: createCollection(),
      groups: createCollection(),
      instance: [],
      statistic: {},
      sticker: {},
      setting: models.setting,
      rpg: createDefaultRpgWorld()
   } as BotDatabase

   const replies: string[] = []
   const sock = {
      reply: async (_jid: string, text: string) => {
         replies.push(text)
      },
      decodeJid: (jid: string) => jid
   } as unknown as ZapoSocket

   const msg = {
      id: 'rpg-1',
      chat: '123@g.us',
      sender: 'alice@s.whatsapp.net',
      mentionedJid: ['bob@s.whatsapp.net'],
      isGroup: true,
      fromMe: false,
      mtype: 'conversation',
      body: '',
      key: { remoteJid: '123@g.us', id: 'rpg-1', participant: 'alice@s.whatsapp.net' },
      download: async () => null,
      reply: async () => undefined,
      react: async () => undefined
   } as ZapoMessage

   const runCmd = async (
      plugin: typeof rpgMainPlugin,
      command: string,
      args: string[] = [],
      user = alice
   ) => {
      const ctx: PluginContext = {
         client: sock,
         args,
         text: args.join(' '),
         body: `.${command} ${args.join(' ')}`.trim(),
         isPrefix: '.',
         prefixes: ['.'],
         command,
         groupMetadata: {},
         participants: [],
         users: user,
         chats: undefined,
         groupSet: {} as PluginContext['groupSet'],
         setting: models.setting,
         isOwner: false,
         isAdmin: false,
         isBotAdmin: false,
         plugins: {},
         Config: { max_upload: 50, max_upload_free: 25 } as BotConfig,
         blockList: [],
         ctx: {} as PluginContext['ctx'],
         store: {},
         system: {} as PluginContext['system'],
         connector: {},
         Utils,
         limitter: () => {}
      }
      await plugin.async(msg, ctx)
   }

   await runCmd(rpgMainPlugin, 'rpg')
   await runCmd(rpgMainPlugin, 'rpgstart', ['mage'])
   await runCmd(rpgMainPlugin, 'rpgprofile')
   await runCmd(rpgMainPlugin, 'rpgeco')
   await runCmd(rpgCombatPlugin, 'hunt')
   await runCmd(rpgCombatPlugin, 'boss')
   await runCmd(rpgEconomyPlugin, 'shop')
   await runCmd(rpgEconomyPlugin, 'transfer', ['@bob', '100'])
   await runCmd(rpgSocialPlugin, 'quest')
   await runCmd(rpgSocialPlugin, 'pet', ['list'])

   assert.equal(alice.rpg?.registered, true)
   assert.equal(alice.rpg?.className, 'mage')
   assert.ok(replies.some((r) => r.includes('D I T B O T S  R P G')))
   assert.ok(replies.some((r) => r.includes('H E R O  P R O F I L E')))
   assert.ok(replies.some((r) => r.includes('R P G  E C O N O M Y')))
   assert.ok(replies.some((r) => r.includes('W O R L D  B O S S')))
   assert.ok(replies.some((r) => r.includes('Transfer *100 gold*')))
})
