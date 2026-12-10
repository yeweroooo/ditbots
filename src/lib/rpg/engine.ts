import type { UserRecord } from '../../types/bot.js'
import { BoundedTtlMap } from '../cache.js'
import {
   RPG_CLASSES,
   RPG_DUNGEONS,
   RPG_ITEMS,
   RPG_MONSTERS,
   RPG_PETS,
   RPG_RECIPES,
   RPG_WORLD_BOSSES
} from './catalog.js'
import {
   DEATH_POCKET_LOSS_RATE,
   DUEL_TAX_RATE,
   GUILD_CREATE_COST,
   MAX_GUILDS,
   MAX_GUILD_LEVEL,
   MAX_PET_LEVEL,
   MAX_UPGRADE_LEVEL,
   addInventoryItem,
   applyPassiveRegen,
   burnGold,
   computeEconomySnapshot,
   createDefaultRpgUser,
   degradeEquipment,
   getCooldownRemainingMs,
   getDynamicBuyPrice,
   getEffectiveStats,
   grantExpAndLevelUp,
   isSafeRecordKey,
   mintGold,
   refreshDailyCounters,
   removeInventoryItem,
   setCooldown
} from './economy.js'
import type {
   RpgClass,
   RpgEquipmentSlot,
   RpgGuild,
   RpgMonsterDefinition,
   RpgQuestProgress,
   RpgQuestType,
   RpgRng,
   RpgUserState,
   RpgWorldBoss,
   RpgWorldState
} from './types.js'

const HUNT_COOLDOWN_MS = 60_000
const ADVENTURE_COOLDOWN_MS = 180_000
const WORK_COOLDOWN_MS = 300_000
const DUNGEON_COOLDOWN_MS = 600_000
const BOSS_COOLDOWN_MS = 120_000
const BOSS_RESPAWN_MS = 4 * 60 * 60_000
const INN_HEAL_BASE_COST = 80
const DUEL_TTL_MS = 120_000

export interface PendingDuel {
   challengerJid: string
   targetJid: string
   wager: number
   createdAt: number
}

const pendingDuels = new BoundedTtlMap<string, PendingDuel>({
   maxSize: 100,
   ttlMs: DUEL_TTL_MS
})

export function clearPendingDuels(): void {
   pendingDuels.clear()
}

export function formatRemainingSeconds(ms: number): string {
   const secs = Math.max(1, Math.ceil(ms / 1000))
   const mins = Math.floor(secs / 60)
   const rem = secs % 60
   return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`
}

function randomInt(min: number, max: number, rng: RpgRng): number {
   return min + Math.floor(rng() * (max - min + 1))
}

export function registerHero(
   rpg: RpgUserState,
   rawClass: string,
   now = Date.now()
): { ok: true; className: RpgClass } | { ok: false; reason: string } {
   if (rpg.registered) {
      return { ok: false, reason: `Karaktermu sudah terdaftar sebagai *${RPG_CLASSES[rpg.className].name}* (Lv.${rpg.level}).` }
   }

   const classKey = rawClass.trim().toLowerCase() as RpgClass
   if (!(classKey in RPG_CLASSES)) {
      return { ok: false, reason: 'Pilih class valid: `warrior`, `mage`, `rogue`, atau `paladin`.' }
   }

   const cls = RPG_CLASSES[classKey]
   const fresh = createDefaultRpgUser(now, classKey)
   Object.assign(rpg, fresh)
   rpg.registered = true
   rpg.gold = 250

   const weapon = RPG_ITEMS[cls.starterWeapon]
   const armor = RPG_ITEMS[cls.starterArmor]
   rpg.equipment.weapon = cls.starterWeapon
   rpg.equipment.weaponDurability = weapon.maxDurability ?? 50
   rpg.equipment.armor = cls.starterArmor
   rpg.equipment.armorDurability = armor.maxDurability ?? 50
   addInventoryItem(rpg, 'potion_hp', 2)

   return { ok: true, className: classKey }
}

export function advanceQuestProgress(
   rpg: RpgUserState,
   type: RpgQuestType,
   amount = 1,
   now = Date.now()
): string[] {
   refreshDailyCounters(rpg, now)
   const newlyCompleted: string[] = []
   for (const task of rpg.quests.tasks) {
      if (task.type !== type || task.progress >= task.target) continue
      task.progress = Math.min(task.target, task.progress + amount)
      if (task.progress >= task.target) newlyCompleted.push(task.title)
   }
   return newlyCompleted
}

function simulateCombat(
   playerHp: number,
   playerAtk: number,
   playerDef: number,
   critChance: number,
   enemyHp: number,
   enemyAtk: number,
   enemyDef: number,
   rng: RpgRng,
   maxRounds = 15
): { won: boolean; remainingHp: number; damageTaken: number; rounds: number } {
   let pHp = playerHp
   let eHp = enemyHp
   let rounds = 0

   while (pHp > 0 && eHp > 0 && rounds < maxRounds) {
      rounds += 1
      const isCrit = rng() < critChance
      const rawHit = Math.max(3, playerAtk - Math.floor(enemyDef * 0.5))
      const pDmg = isCrit ? Math.floor(rawHit * 1.65) : rawHit
      eHp -= pDmg
      if (eHp <= 0) break

      const eDmg = Math.max(2, enemyAtk - Math.floor(playerDef * 0.55))
      pHp -= eDmg
   }

   const won = eHp <= 0 && pHp > 0
   const remainingHp = Math.max(1, pHp)
   return {
      won,
      remainingHp: won ? remainingHp : 1,
      damageTaken: Math.max(0, playerHp - (won ? remainingHp : 1)),
      rounds
   }
}

function applyDeathPenalty(
   rpg: RpgUserState,
   world: RpgWorldState,
   now: number
): number {
   rpg.hp = Math.max(1, Math.floor(rpg.maxHp * 0.2))
   rpg.losses += 1
   const lostGold = Math.floor(rpg.gold * DEATH_POCKET_LOSS_RATE)
   if (lostGold > 0) {
      burnGold(rpg, world, lostGold, 'other', now)
   }
   return lostGold
}

function pickMonsterForLevel(level: number, rng: RpgRng): RpgMonsterDefinition {
   const eligible = RPG_MONSTERS.filter((m) => m.minLevel <= level + 2)
   const pool = eligible.length ? eligible : [RPG_MONSTERS[0]]
   return pool[Math.floor(rng() * pool.length)]
}

export interface HuntResult {
   ok: boolean
   reason?: string
   won?: boolean
   monsterName?: string
   damageTaken?: number
   goldGained?: number
   goldLost?: number
   expGained?: number
   levelsGained?: number
   drops?: string[]
   questsDone?: string[]
}

export function runHunt(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   now = Date.now(),
   rng: RpgRng = Math.random
): HuntResult {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter. Ketik `.rpgstart warrior`.' }
   applyPassiveRegen(rpg, now)

   const cd = getCooldownRemainingMs(rpg, 'hunt', HUNT_COOLDOWN_MS, now)
   if (cd > 0) return { ok: false, reason: `Cooldown berburu: ${formatRemainingSeconds(cd)}.` }
   if (rpg.stamina < 10) return { ok: false, reason: 'Stamina tidak cukup (butuh 10). Tunggu regen atau pakai elixir.' }
   if (rpg.hp < 15) return { ok: false, reason: 'HP terlalu kritis (<15). Gunakan `.heal` terlebih dahulu.' }

   const monster = pickMonsterForLevel(rpg.level, rng)
   const stats = getEffectiveStats(rpg, world)
   rpg.stamina -= 10
   setCooldown(rpg, 'hunt', now)
   degradeEquipment(rpg, 1)

   const battle = simulateCombat(
      rpg.hp,
      stats.atk,
      stats.def,
      stats.critChance,
      monster.hp,
      monster.atk,
      monster.def,
      rng
   )

   if (!battle.won) {
      const goldLost = applyDeathPenalty(rpg, world, now)
      return {
         ok: true,
         won: false,
         monsterName: monster.name,
         damageTaken: battle.damageTaken,
         goldLost
      }
   }

   rpg.hp = battle.remainingHp
   rpg.wins += 1

   const baseGold = randomInt(monster.goldMin, monster.goldMax, rng)
   const boostedGold = Math.floor(baseGold * (1 + stats.goldBonus))
   const goldGained = mintGold(rpg, world, users, boostedGold, now)

   const rawExp = Math.floor(monster.expReward * (1 + stats.expBonus))
   const { expAdded, levelsGained } = grantExpAndLevelUp(rpg, rawExp)

   const drops: string[] = []
   for (const drop of monster.drops) {
      if (rng() < drop.chance && addInventoryItem(rpg, drop.itemId, 1)) {
         drops.push(RPG_ITEMS[drop.itemId]?.name ?? drop.itemId)
      }
   }

   const questsDone = advanceQuestProgress(rpg, 'hunt', 1, now)
   return {
      ok: true,
      won: true,
      monsterName: monster.name,
      damageTaken: battle.damageTaken,
      goldGained,
      expGained: expAdded,
      levelsGained,
      drops,
      questsDone
   }
}

export interface AdventureResult {
   ok: boolean
   reason?: string
   eventTitle?: string
   narrative?: string
   goldGained?: number
   goldLost?: number
   expGained?: number
   levelsGained?: number
   drops?: string[]
   questsDone?: string[]
}

export function runAdventure(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   now = Date.now(),
   rng: RpgRng = Math.random
): AdventureResult {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter. Ketik `.rpgstart warrior`.' }
   applyPassiveRegen(rpg, now)

   const cd = getCooldownRemainingMs(rpg, 'adventure', ADVENTURE_COOLDOWN_MS, now)
   if (cd > 0) return { ok: false, reason: `Cooldown petualangan: ${formatRemainingSeconds(cd)}.` }
   if (rpg.stamina < 20) return { ok: false, reason: 'Stamina tidak cukup (butuh 20).' }
   if (rpg.hp < 25) return { ok: false, reason: 'HP terlalu rendah (<25). Gunakan `.heal` dulu.' }

   const stats = getEffectiveStats(rpg, world)
   rpg.stamina -= 20
   setCooldown(rpg, 'adventure', now)
   degradeEquipment(rpg, 2)

   const roll = rng()
   const drops: string[] = []

   if (roll < 0.35) {
      // Treasure ruin event
      const baseGold = randomInt(140, 260, rng) + rpg.level * 18
      const goldGained = mintGold(rpg, world, users, Math.floor(baseGold * (1 + stats.goldBonus)), now)
      const { expAdded, levelsGained } = grantExpAndLevelUp(rpg, 85 + rpg.level * 12)
      const mat = rng() < 0.35 ? 'crystal' : 'iron_ore'
      addInventoryItem(rpg, mat, 1)
      drops.push(RPG_ITEMS[mat].name)
      const questsDone = advanceQuestProgress(rpg, 'adventure', 1, now)
      return {
         ok: true,
         eventTitle: 'Reruntuhan Kuno',
         narrative: 'Kamu menemukan peti harta tersembunyi di balik reruntuhan.',
         goldGained,
         expGained: expAdded,
         levelsGained,
         drops,
         questsDone
      }
   }

   if (roll < 0.78) {
      // Ambush encounter
      const monster = pickMonsterForLevel(rpg.level + 1, rng)
      const battle = simulateCombat(
         rpg.hp,
         stats.atk,
         stats.def,
         stats.critChance,
         Math.floor(monster.hp * 1.2),
         Math.floor(monster.atk * 1.1),
         monster.def,
         rng
      )
      if (!battle.won) {
         const goldLost = applyDeathPenalty(rpg, world, now)
         return {
            ok: true,
            eventTitle: `Penyergapan ${monster.name}`,
            narrative: `Kamu kalah bertarung melawan ${monster.name} dan mundur ke kota.`,
            goldLost
         }
      }
      rpg.hp = battle.remainingHp
      rpg.wins += 1
      const goldGained = mintGold(
         rpg,
         world,
         users,
         Math.floor(randomInt(monster.goldMin, monster.goldMax, rng) * 1.4 * (1 + stats.goldBonus)),
         now
      )
      const { expAdded, levelsGained } = grantExpAndLevelUp(rpg, Math.floor(monster.expReward * 1.5))
      if (rng() < 0.5) {
         addInventoryItem(rpg, 'monster_fang', 1)
         drops.push(RPG_ITEMS.monster_fang.name)
      }
      const questsDone = advanceQuestProgress(rpg, 'adventure', 1, now)
      return {
         ok: true,
         eventTitle: `Menang vs ${monster.name}`,
         narrative: `Kamu mengalahkan ${monster.name} yang menghadang di jalan hutan.`,
         goldGained,
         expGained: expAdded,
         levelsGained,
         drops,
         questsDone
      }
   }

   // Ancient shrine blessing
   const healAmt = Math.floor(rpg.maxHp * 0.25)
   rpg.hp = Math.min(rpg.maxHp, rpg.hp + healAmt)
   const goldGained = mintGold(rpg, world, users, 90 + rpg.level * 10, now)
   const { expAdded, levelsGained } = grantExpAndLevelUp(rpg, 110 + rpg.level * 15)
   if (rng() < 0.25) {
      addInventoryItem(rpg, 'dungeon_key', 1)
      drops.push(RPG_ITEMS.dungeon_key.name)
   }
   const questsDone = advanceQuestProgress(rpg, 'adventure', 1, now)
   return {
      ok: true,
      eventTitle: 'Kuil Penyembuhan',
      narrative: `Air suci memulihkan +${healAmt} HP dan memberi berkah pengetahuan.`,
      goldGained,
      expGained: expAdded,
      levelsGained,
      drops,
      questsDone
   }
}

export function runWork(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   now = Date.now(),
   rng: RpgRng = Math.random
): { ok: true; job: string; goldGained: number; expGained: number; levelsGained: number } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter. Ketik `.rpgstart warrior`.' }
   applyPassiveRegen(rpg, now)

   const cd = getCooldownRemainingMs(rpg, 'work', WORK_COOLDOWN_MS, now)
   if (cd > 0) return { ok: false, reason: `Cooldown bekerja: ${formatRemainingSeconds(cd)}.` }
   if (rpg.stamina < 8) return { ok: false, reason: 'Stamina tidak cukup (butuh 8).' }

   const jobs = ['Menempa besi di bengkel', 'Menjaga gerbang kota', 'Mengawal karavan dagang', 'Meramu ramuan desa']
   const job = jobs[Math.floor(rng() * jobs.length)]
   rpg.stamina -= 8
   setCooldown(rpg, 'work', now)

   const goldGained = mintGold(rpg, world, users, randomInt(85, 145, rng) + rpg.level * 8, now)
   const { expAdded, levelsGained } = grantExpAndLevelUp(rpg, 35 + rpg.level * 4)
   return { ok: true, job, goldGained, expGained: expAdded, levelsGained }
}

export function claimDaily(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   now = Date.now()
): { ok: true; goldGained: number; expGained: number; levelsGained: number } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter. Ketik `.rpgstart warrior`.' }
   const todayKey = new Date(now).toISOString().slice(0, 10)
   const lastDailyDay = rpg.cooldowns.dailyDay ? new Date(rpg.cooldowns.dailyDay).toISOString().slice(0, 10) : ''
   if (lastDailyDay === todayKey) {
      return { ok: false, reason: 'Hadiah harian sudah diklaim hari ini. Kembali lagi besok!' }
   }

   rpg.cooldowns.dailyDay = now
   const goldGained = mintGold(rpg, world, users, 200 + rpg.level * 25, now, { countAction: false })
   const { expAdded, levelsGained } = grantExpAndLevelUp(rpg, 80 + rpg.level * 15)
   addInventoryItem(rpg, 'potion_hp', 1)
   return { ok: true, goldGained, expGained: expAdded, levelsGained }
}

export interface DungeonResult {
   ok: boolean
   reason?: string
   won?: boolean
   dungeonName?: string
   bossName?: string
   goldGained?: number
   goldLost?: number
   expGained?: number
   levelsGained?: number
   drops?: string[]
   questsDone?: string[]
}

export function runDungeon(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   rawTierId: string,
   now = Date.now(),
   rng: RpgRng = Math.random
): DungeonResult {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter. Ketik `.rpgstart warrior`.' }
   applyPassiveRegen(rpg, now)

   const tierKey = rawTierId.trim().toLowerCase() || 'goblin_cave'
   const dungeon = RPG_DUNGEONS[tierKey]
   if (!dungeon) {
      return {
         ok: false,
         reason: `Dungeon tidak dikenal. Pilihan: ${Object.keys(RPG_DUNGEONS).join(', ')}`
      }
   }

   if (rpg.level < dungeon.minLevel) {
      return { ok: false, reason: `Minimal Lv.${dungeon.minLevel} untuk masuk *${dungeon.name}*.` }
   }
   const cd = getCooldownRemainingMs(rpg, 'dungeon', DUNGEON_COOLDOWN_MS, now)
   if (cd > 0) return { ok: false, reason: `Cooldown dungeon: ${formatRemainingSeconds(cd)}.` }
   if (rpg.stamina < dungeon.staminaCost) {
      return { ok: false, reason: `Stamina tidak cukup (butuh ${dungeon.staminaCost}).` }
   }
   if (rpg.hp < Math.floor(rpg.maxHp * 0.35)) {
      return { ok: false, reason: 'HP minimal 35% dari Max HP untuk memasuki dungeon.' }
   }
   if (dungeon.keyRequired && !removeInventoryItem(rpg, 'dungeon_key', 1)) {
      return { ok: false, reason: `Butuh 1 *Dungeon Key* untuk masuk ke *${dungeon.name}*.` }
   }

   const stats = getEffectiveStats(rpg, world)
   rpg.stamina -= dungeon.staminaCost
   setCooldown(rpg, 'dungeon', now)
   degradeEquipment(rpg, 3)

   let currentHp = rpg.hp
   for (let w = 0; w < dungeon.waves; w += 1) {
      const waveSim = simulateCombat(
         currentHp,
         stats.atk,
         stats.def,
         stats.critChance,
         Math.floor(dungeon.bossHp * 0.35),
         Math.floor(dungeon.bossAtk * 0.65),
         Math.floor(dungeon.bossDef * 0.5),
         rng,
         10
      )
      if (!waveSim.won) {
         const goldLost = applyDeathPenalty(rpg, world, now)
         return { ok: true, won: false, dungeonName: dungeon.name, bossName: dungeon.bossName, goldLost }
      }
      currentHp = waveSim.remainingHp
   }

   const bossSim = simulateCombat(
      currentHp,
      stats.atk,
      stats.def,
      stats.critChance,
      dungeon.bossHp,
      dungeon.bossAtk,
      dungeon.bossDef,
      rng,
      18
   )
   if (!bossSim.won) {
      const goldLost = applyDeathPenalty(rpg, world, now)
      return { ok: true, won: false, dungeonName: dungeon.name, bossName: dungeon.bossName, goldLost }
   }

   rpg.hp = bossSim.remainingHp
   rpg.wins += 1
   rpg.dungeonsCleared += 1

   const goldGained = mintGold(rpg, world, users, Math.floor(dungeon.goldReward * (1 + stats.goldBonus)), now)
   const { expAdded, levelsGained } = grantExpAndLevelUp(rpg, Math.floor(dungeon.expReward * (1 + stats.expBonus)))

   const drops: string[] = []
   for (const g of dungeon.guaranteedDrops) {
      if (addInventoryItem(rpg, g.itemId, g.qty)) {
         drops.push(`${g.qty}x ${RPG_ITEMS[g.itemId].name}`)
      }
   }
   for (const b of dungeon.bonusDrops) {
      if (rng() < b.chance && addInventoryItem(rpg, b.itemId, 1)) {
         drops.push(`1x ${RPG_ITEMS[b.itemId].name}`)
      }
   }

   const questsDone = advanceQuestProgress(rpg, 'dungeon', 1, now)
   return {
      ok: true,
      won: true,
      dungeonName: dungeon.name,
      bossName: dungeon.bossName,
      goldGained,
      expGained: expAdded,
      levelsGained,
      drops,
      questsDone
   }
}

export function runShopBuy(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   rawItemId: string,
   qty = 1,
   now = Date.now()
): { ok: true; itemName: string; qty: number; totalCost: number } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter. Ketik `.rpgstart warrior`.' }
   const itemId = rawItemId.trim().toLowerCase()
   const item = RPG_ITEMS[itemId]
   if (!item) return { ok: false, reason: `Item \`${itemId}\` tidak ditemukan.` }
   if (item.buyPrice === null) return { ok: false, reason: `${item.name} hanya bisa didapat dari drop/crafting.` }
   if (!Number.isSafeInteger(qty) || qty < 1 || qty > 100) {
      return { ok: false, reason: 'Jumlah beli harus antara 1 sampai 100.' }
   }

   const snapshot = computeEconomySnapshot(users, world)
   const unitPrice = getDynamicBuyPrice(item, snapshot) ?? item.buyPrice
   const totalCost = unitPrice * qty

   if (!burnGold(rpg, world, totalCost, 'shop', now)) {
      return { ok: false, reason: `Gold tidak cukup (butuh ${totalCost} gold, dimiliki ${rpg.gold}).` }
   }

   addInventoryItem(rpg, itemId, qty)
   return { ok: true, itemName: item.name, qty, totalCost }
}

export function runShopSell(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   rawItemId: string,
   qty = 1,
   now = Date.now()
): { ok: true; itemName: string; qty: number; goldReceived: number } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter. Ketik `.rpgstart warrior`.' }
   const itemId = rawItemId.trim().toLowerCase()
   const item = RPG_ITEMS[itemId]
   if (!item) return { ok: false, reason: `Item \`${itemId}\` tidak ditemukan.` }
   if (!Number.isSafeInteger(qty) || qty < 1 || qty > 1000) {
      return { ok: false, reason: 'Jumlah jual tidak valid.' }
   }
   if (!removeInventoryItem(rpg, itemId, qty)) {
      return { ok: false, reason: `Stok ${item.name} di inventory tidak cukup.` }
   }

   const goldReceived = mintGold(rpg, world, users, item.sellPrice * qty, now, { countAction: false })
   return { ok: true, itemName: item.name, qty, goldReceived }
}

export function runCraft(
   rpg: RpgUserState,
   world: RpgWorldState,
   rawItemId: string,
   now = Date.now()
): { ok: true; itemName: string; qty: number; goldCost: number; questsDone: string[] } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter. Ketik `.rpgstart warrior`.' }
   const itemId = rawItemId.trim().toLowerCase()
   const recipe = RPG_RECIPES[itemId]
   if (!recipe) {
      return { ok: false, reason: `Resep tidak ditemukan. Tersedia: ${Object.keys(RPG_RECIPES).join(', ')}` }
   }

   for (const [matId, needed] of Object.entries(recipe.ingredients)) {
      if ((rpg.inventory[matId] ?? 0) < needed) {
         return {
            ok: false,
            reason: `Bahan kurang: butuh ${needed}x ${RPG_ITEMS[matId]?.name ?? matId} (dimiliki: ${rpg.inventory[matId] ?? 0}).`
         }
      }
   }

   if (!burnGold(rpg, world, recipe.goldCost, 'shop', now)) {
      return { ok: false, reason: `Gold tidak cukup untuk biaya craft (${recipe.goldCost} gold).` }
   }

   for (const [matId, needed] of Object.entries(recipe.ingredients)) {
      removeInventoryItem(rpg, matId, needed)
   }
   addInventoryItem(rpg, recipe.outputId, recipe.outputQty)
   const questsDone = advanceQuestProgress(rpg, 'craft', 1, now)

   return {
      ok: true,
      itemName: RPG_ITEMS[recipe.outputId]?.name ?? recipe.outputId,
      qty: recipe.outputQty,
      goldCost: recipe.goldCost,
      questsDone
   }
}

export function runEquip(
   rpg: RpgUserState,
   rawItemId: string
): { ok: true; slot: RpgEquipmentSlot; itemName: string } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter. Ketik `.rpgstart warrior`.' }
   const itemId = rawItemId.trim().toLowerCase()
   const item = RPG_ITEMS[itemId]
   if (!item || (item.category !== 'weapon' && item.category !== 'armor')) {
      return { ok: false, reason: 'Item tersebut bukan weapon atau armor yang bisa dipakai.' }
   }
   if ((item.minLevel ?? 1) > rpg.level) {
      return { ok: false, reason: `Minimal Lv.${item.minLevel} untuk memakai *${item.name}*.` }
   }
   if (!removeInventoryItem(rpg, itemId, 1)) {
      return { ok: false, reason: `Kamu tidak memiliki ${item.name} di inventory.` }
   }

   const slot: RpgEquipmentSlot = item.category
   if (slot === 'weapon') {
      if (rpg.equipment.weapon) addInventoryItem(rpg, rpg.equipment.weapon, 1)
      rpg.equipment.weapon = itemId
      rpg.equipment.weaponDurability = item.maxDurability ?? 50
      rpg.equipment.weaponUpgrade = 0
   } else {
      if (rpg.equipment.armor) addInventoryItem(rpg, rpg.equipment.armor, 1)
      rpg.equipment.armor = itemId
      rpg.equipment.armorDurability = item.maxDurability ?? 50
      rpg.equipment.armorUpgrade = 0
   }

   return { ok: true, slot, itemName: item.name }
}

export function runUseItem(
   rpg: RpgUserState,
   rawItemId: string
): { ok: true; message: string } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter.' }
   const itemId = rawItemId.trim().toLowerCase()
   const item = RPG_ITEMS[itemId]
   if (!item || item.category !== 'consumable' || (!item.healHp && !item.restoreStamina)) {
      return { ok: false, reason: 'Item tersebut tidak bisa langsung dipakai di sini.' }
   }
   if (!removeInventoryItem(rpg, itemId, 1)) {
      return { ok: false, reason: `Kamu tidak punya ${item.name}.` }
   }

   const changes: string[] = []
   if (item.healHp) {
      const before = rpg.hp
      rpg.hp = Math.min(rpg.maxHp, rpg.hp + item.healHp)
      changes.push(`+${rpg.hp - before} HP`)
   }
   if (item.restoreStamina) {
      const before = rpg.stamina
      rpg.stamina = Math.min(rpg.maxStamina, rpg.stamina + item.restoreStamina)
      changes.push(`+${rpg.stamina - before} Stamina`)
   }
   return { ok: true, message: `Menggunakan *${item.name}* (${changes.join(', ')}).` }
}

export function runHeal(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   now = Date.now()
): { ok: true; method: 'potion' | 'inn'; costGold: number; hp: number; maxHp: number } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter.' }
   if (rpg.hp >= rpg.maxHp) return { ok: false, reason: 'HP sudah penuh!' }

   if ((rpg.inventory.potion_hp ?? 0) > 0 && removeInventoryItem(rpg, 'potion_hp', 1)) {
      rpg.hp = Math.min(rpg.maxHp, rpg.hp + (RPG_ITEMS.potion_hp.healHp ?? 60))
      return { ok: true, method: 'potion', costGold: 0, hp: rpg.hp, maxHp: rpg.maxHp }
   }

   const snapshot = computeEconomySnapshot(users, world)
   const innCost = Math.ceil((INN_HEAL_BASE_COST + rpg.level * 12) * snapshot.priceMultiplier)
   if (!burnGold(rpg, world, innCost, 'shop', now)) {
      return { ok: false, reason: `Tidak punya HP Potion dan gold tidak cukup untuk penginapan (${innCost} gold).` }
   }

   rpg.hp = rpg.maxHp
   return { ok: true, method: 'inn', costGold: innCost, hp: rpg.hp, maxHp: rpg.maxHp }
}

export function runBlacksmithRepair(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   now = Date.now()
): { ok: true; costGold: number; usedOre: boolean } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter.' }

   const weapon = rpg.equipment.weapon ? RPG_ITEMS[rpg.equipment.weapon] : undefined
   const armor = rpg.equipment.armor ? RPG_ITEMS[rpg.equipment.armor] : undefined
   const weaponMissing = weapon ? Math.max(0, (weapon.maxDurability ?? 50) - rpg.equipment.weaponDurability) : 0
   const armorMissing = armor ? Math.max(0, (armor.maxDurability ?? 50) - rpg.equipment.armorDurability) : 0
   const totalMissing = weaponMissing + armorMissing
   if (totalMissing === 0) return { ok: false, reason: 'Semua equipment masih dalam kondisi 100%!' }

   const snapshot = computeEconomySnapshot(users, world)
   const rawCost = Math.max(40, totalMissing * 4)
   const hasOre = (rpg.inventory.iron_ore ?? 0) > 0
   const discounted = hasOre ? Math.floor(rawCost * 0.5) : rawCost
   const finalCost = Math.ceil(discounted * snapshot.priceMultiplier)

   if (!burnGold(rpg, world, finalCost, 'repair', now)) {
      return { ok: false, reason: `Gold tidak cukup untuk repair (${finalCost} gold).` }
   }
   if (hasOre) removeInventoryItem(rpg, 'iron_ore', 1)

   if (weapon) rpg.equipment.weaponDurability = weapon.maxDurability ?? 50
   if (armor) rpg.equipment.armorDurability = armor.maxDurability ?? 50

   return { ok: true, costGold: finalCost, usedOre: hasOre }
}

export function runBlacksmithUpgrade(
   rpg: RpgUserState,
   world: RpgWorldState,
   slot: RpgEquipmentSlot,
   now = Date.now()
): { ok: true; slot: RpgEquipmentSlot; newLevel: number; costGold: number } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter.' }

   const itemId = slot === 'weapon' ? rpg.equipment.weapon : rpg.equipment.armor
   const currentUpgrade = slot === 'weapon' ? rpg.equipment.weaponUpgrade : rpg.equipment.armorUpgrade
   if (!itemId) return { ok: false, reason: `Tidak ada ${slot} yang sedang dipakai.` }
   if (currentUpgrade >= MAX_UPGRADE_LEVEL) {
      return { ok: false, reason: `${slot} sudah mencapai batas upgrade (+${MAX_UPGRADE_LEVEL}).` }
   }

   const costGold = Math.floor(400 * Math.pow(1.65, currentUpgrade))
   const crystalsNeeded = currentUpgrade >= 5 ? 2 : 1
   if ((rpg.inventory.crystal ?? 0) < crystalsNeeded) {
      return { ok: false, reason: `Butuh ${crystalsNeeded}x Mana Crystal untuk upgrade ke +${currentUpgrade + 1}.` }
   }
   if (!burnGold(rpg, world, costGold, 'repair', now)) {
      return { ok: false, reason: `Gold tidak cukup untuk upgrade (${costGold} gold).` }
   }

   removeInventoryItem(rpg, 'crystal', crystalsNeeded)
   if (slot === 'weapon') rpg.equipment.weaponUpgrade += 1
   else rpg.equipment.armorUpgrade += 1

   return { ok: true, slot, newLevel: currentUpgrade + 1, costGold }
}

export function getOrSpawnWorldBoss(
   world: RpgWorldState,
   now = Date.now(),
   rng: RpgRng = Math.random
): { boss: RpgWorldBoss; respawnWaitMs: number } {
   const current = world.worldBoss
   if (current && current.hp > 0) {
      return { boss: current, respawnWaitMs: 0 }
   }
   if (current && current.hp <= 0 && now < current.respawnAt) {
      return { boss: current, respawnWaitMs: current.respawnAt - now }
   }

   const tpl = RPG_WORLD_BOSSES[Math.floor(rng() * RPG_WORLD_BOSSES.length)]
   const spawned: RpgWorldBoss = {
      id: tpl.id,
      name: tpl.name,
      level: tpl.level,
      hp: tpl.maxHp,
      maxHp: tpl.maxHp,
      atk: tpl.atk,
      rewardPoolGold: tpl.rewardPoolGold,
      rewardPoolExp: tpl.rewardPoolExp,
      contributors: {},
      spawnedAt: now,
      defeatedAt: null,
      respawnAt: 0
   }
   world.worldBoss = spawned
   return { boss: spawned, respawnWaitMs: 0 }
}

export interface WorldBossAttackResult {
   ok: boolean
   reason?: string
   bossName?: string
   damageDealt?: number
   damageTaken?: number
   bossRemainingHp?: number
   bossMaxHp?: number
   defeated?: boolean
   rewardGold?: number
   rewardExp?: number
   bonusScaleDropped?: boolean
   goldLost?: number
}

export function runWorldBossAttack(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: UserRecord[],
   attackerJid: string,
   now = Date.now(),
   rng: RpgRng = Math.random
): WorldBossAttackResult {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter.' }
   applyPassiveRegen(rpg, now)

   const { boss, respawnWaitMs } = getOrSpawnWorldBoss(world, now, rng)
   if (respawnWaitMs > 0) {
      return {
         ok: false,
         reason: `World Boss *${boss.name}* sudah dikalahkan! Respawn dalam ${formatRemainingSeconds(respawnWaitMs)}.`
      }
   }

   const cd = getCooldownRemainingMs(rpg, 'boss', BOSS_COOLDOWN_MS, now)
   if (cd > 0) return { ok: false, reason: `Cooldown raid boss: ${formatRemainingSeconds(cd)}.` }
   if (rpg.stamina < 15) return { ok: false, reason: 'Stamina tidak cukup (butuh 15).' }
   if (rpg.hp < 25) return { ok: false, reason: 'HP terlalu rendah (<25).' }

   const stats = getEffectiveStats(rpg, world)
   rpg.stamina -= 15
   setCooldown(rpg, 'boss', now)
   degradeEquipment(rpg, 2)

   const isCrit = rng() < stats.critChance
   const damageDealt = Math.max(10, Math.floor((stats.atk * 2.2 + rpg.level * 4) * (isCrit ? 1.5 : 1)))
   const actualDamage = Math.min(boss.hp, damageDealt)
   boss.hp -= actualDamage
   boss.contributors[attackerJid] = (boss.contributors[attackerJid] ?? 0) + actualDamage
   rpg.bossDamageTotal += actualDamage
   advanceQuestProgress(rpg, 'boss', 1, now)

   if (boss.hp > 0) {
      const counter = Math.max(5, Math.floor(boss.atk - stats.def * 0.5))
      if (rpg.hp <= counter) {
         const goldLost = applyDeathPenalty(rpg, world, now)
         return {
            ok: true,
            bossName: boss.name,
            damageDealt: actualDamage,
            damageTaken: counter,
            bossRemainingHp: boss.hp,
            bossMaxHp: boss.maxHp,
            defeated: false,
            goldLost
         }
      }
      rpg.hp -= counter
      return {
         ok: true,
         bossName: boss.name,
         damageDealt: actualDamage,
         damageTaken: counter,
         bossRemainingHp: boss.hp,
         bossMaxHp: boss.maxHp,
         defeated: false
      }
   }

   // Boss defeated: distribute reward pool proportionally by damage dealt.
   boss.defeatedAt = now
   boss.respawnAt = now + BOSS_RESPAWN_MS
   const totalDamage = Object.values(boss.contributors).reduce((sum, dmg) => sum + dmg, 0) || 1

   let attackerRewardGold = 0
   let attackerRewardExp = 0
   for (const [jid, dmg] of Object.entries(boss.contributors)) {
      const targetUser = users.find((u) => u.jid === jid)
      if (!targetUser?.rpg?.registered) continue
      const share = dmg / totalDamage
      const shareGold = Math.max(50, Math.floor(boss.rewardPoolGold * share))
      const shareExp = Math.max(40, Math.floor(boss.rewardPoolExp * share))
      const minted = mintGold(targetUser.rpg, world, users, shareGold, now, { countAction: false })
      grantExpAndLevelUp(targetUser.rpg, shareExp)
      if (jid === attackerJid) {
         attackerRewardGold = minted
         attackerRewardExp = shareExp
      }
   }

   const bonusScaleDropped = addInventoryItem(rpg, 'dragon_scale', 1)
   return {
      ok: true,
      bossName: boss.name,
      damageDealt: actualDamage,
      damageTaken: 0,
      bossRemainingHp: 0,
      bossMaxHp: boss.maxHp,
      defeated: true,
      rewardGold: attackerRewardGold,
      rewardExp: attackerRewardExp,
      bonusScaleDropped
   }
}

export function runGuildAction(
   rpg: RpgUserState,
   world: RpgWorldState,
   userJid: string,
   action: string,
   arg = '',
   now = Date.now()
): { ok: true; message: string } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter.' }
   const op = action.trim().toLowerCase()

   if (op === 'list') {
      const list = Object.values(world.guilds)
      if (!list.length) return { ok: true, message: 'Belum ada guild. Buat dengan `.guild create <nama>`.' }
      const lines = list
         .sort((a, b) => b.level - a.level || b.treasury - a.treasury)
         .slice(0, 10)
         .map((g, i) => `${i + 1}. *${g.name}* (\`${g.id}\`) — Lv.${g.level} (${g.members.length} member)`)
      return { ok: true, message: `乂  *G U I L D  L I S T*\n\n${lines.join('\n')}` }
   }

   if (op === 'info') {
      if (!rpg.guildId || !world.guilds[rpg.guildId]) {
         return { ok: false, reason: 'Kamu belum bergabung di guild mana pun.' }
      }
      const g = world.guilds[rpg.guildId]
      return {
         ok: true,
         message:
            `乂  *G U I L D  I N F O*\n\n` +
            `   ◦ *Nama* : ${g.name} (\`${g.id}\`)\n` +
            `   ◦ *Level* : ${g.level} (+${Math.min(20, g.level * 2)}% ATK/DEF)\n` +
            `   ◦ *Members* : ${g.members.length}\n` +
            `   ◦ *Treasury* : ${g.treasury} gold`
      }
   }

   if (op === 'create') {
      if (rpg.guildId) return { ok: false, reason: 'Keluar dari guild lama dulu sebelum membuat guild baru.' }
      if (Object.keys(world.guilds).length >= MAX_GUILDS) {
         return { ok: false, reason: 'Kapasitas total guild server sudah penuh.' }
      }
      const cleanName = arg.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 24)
      if (cleanName.length < 3) return { ok: false, reason: 'Nama guild minimal 3 karakter alfanumerik.' }
      const slug = cleanName.toLowerCase().replace(/\s+/g, '_')
      if (!isSafeRecordKey(slug) || world.guilds[slug]) {
         return { ok: false, reason: 'ID guild tersebut sudah digunakan atau tidak valid.' }
      }
      if (!burnGold(rpg, world, GUILD_CREATE_COST, 'guild', now)) {
         return { ok: false, reason: `Butuh ${GUILD_CREATE_COST} gold untuk mendirikan guild.` }
      }
      const guild: RpgGuild = {
         id: slug,
         name: cleanName,
         leaderJid: userJid,
         members: [userJid],
         level: 1,
         treasury: 0,
         createdAt: now
      }
      world.guilds[slug] = guild
      rpg.guildId = slug
      return { ok: true, message: `Guild *${cleanName}* (\`${slug}\`) berhasil dibuat! Biaya ${GUILD_CREATE_COST} gold.` }
   }

   if (op === 'join') {
      if (rpg.guildId) return { ok: false, reason: 'Kamu sudah tergabung di sebuah guild.' }
      const slug = arg.trim().toLowerCase()
      const guild = isSafeRecordKey(slug) ? world.guilds[slug] : undefined
      if (!guild) return { ok: false, reason: `Guild \`${slug}\` tidak ditemukan.` }
      if (!guild.members.includes(userJid)) guild.members.push(userJid)
      rpg.guildId = slug
      return { ok: true, message: `Berhasil bergabung ke guild *${guild.name}* (+${guild.level * 2}% ATK/DEF).` }
   }

   if (op === 'leave') {
      if (!rpg.guildId || !world.guilds[rpg.guildId]) return { ok: false, reason: 'Kamu tidak berada di guild.' }
      const guild = world.guilds[rpg.guildId]
      guild.members = guild.members.filter((m) => m !== userJid)
      const oldName = guild.name
      if (guild.members.length === 0) {
         delete world.guilds[rpg.guildId]
      } else if (guild.leaderJid === userJid) {
         guild.leaderJid = guild.members[0]
      }
      rpg.guildId = null
      return { ok: true, message: `Kamu keluar dari guild *${oldName}*.` }
   }

   if (op === 'donate') {
      if (!rpg.guildId || !world.guilds[rpg.guildId]) return { ok: false, reason: 'Kamu belum bergabung di guild.' }
      const amount = Number.parseInt(arg, 10)
      if (!Number.isSafeInteger(amount) || amount < 50) {
         return { ok: false, reason: 'Minimal donasi guild adalah 50 gold.' }
      }
      if (!burnGold(rpg, world, amount, 'guild', now)) {
         return { ok: false, reason: `Gold tidak cukup (dimiliki: ${rpg.gold}).` }
      }
      const guild = world.guilds[rpg.guildId]
      guild.treasury += amount
      let leveledUp = false
      while (guild.level < MAX_GUILD_LEVEL) {
         const needed = guild.level * 2_000
         if (guild.treasury < needed) break
         guild.treasury -= needed
         guild.level += 1
         leveledUp = true
      }
      return {
         ok: true,
         message:
            `Donasi ${amount} gold ke guild *${guild.name}* berhasil.` +
            (leveledUp ? ` 🎉 Guild naik ke *Lv.${guild.level}*!` : '')
      }
   }

   return { ok: false, reason: 'Subperintah guild: `list`, `info`, `create <nama>`, `join <id>`, `donate <jumlah>`, `leave`.' }
}

export function runPetAction(
   rpg: RpgUserState,
   world: RpgWorldState,
   action: string,
   arg = '',
   now = Date.now()
): { ok: true; message: string } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter.' }
   const op = action.trim().toLowerCase()

   if (op === 'list') {
      const list = Object.values(RPG_PETS).map(
         (p) => `• *${p.name}* (\`${p.id}\`) — ${p.adoptCost}g\n  ${p.description}`
      )
      return { ok: true, message: `乂  *P E T  S H O P*\n\n${list.join('\n')}` }
   }

   if (op === 'adopt') {
      const petId = arg.trim().toLowerCase()
      const petDef = RPG_PETS[petId]
      if (!petDef) return { ok: false, reason: `Pet tidak dikenal. Pilihan: ${Object.keys(RPG_PETS).join(', ')}` }
      if (rpg.pet) return { ok: false, reason: `Kamu sudah memiliki pet (${rpg.pet.name}).` }
      if (!burnGold(rpg, world, petDef.adoptCost, 'shop', now)) {
         return { ok: false, reason: `Butuh ${petDef.adoptCost} gold untuk mengadopsi ${petDef.name}.` }
      }
      rpg.pet = { id: petId, name: petDef.name, level: 1, exp: 0, hunger: 100 }
      return { ok: true, message: `Berhasil mengadopsi *${petDef.name}* (Lv.1)!` }
   }

   if (op === 'feed') {
      if (!rpg.pet) return { ok: false, reason: 'Kamu belum memiliki pet.' }
      if (!removeInventoryItem(rpg, 'pet_food', 1)) {
         return { ok: false, reason: 'Butuh 1x *Pet Food* (beli di `.buy pet_food`).' }
      }
      rpg.pet.hunger = Math.min(100, rpg.pet.hunger + 35)
      rpg.pet.exp += 40
      let leveled = false
      while (rpg.pet.level < MAX_PET_LEVEL && rpg.pet.exp >= rpg.pet.level * 100) {
         rpg.pet.exp -= rpg.pet.level * 100
         rpg.pet.level += 1
         leveled = true
      }
      return {
         ok: true,
         message:
            `Memberi makan *${rpg.pet.name}* (Hunger: ${rpg.pet.hunger}%, Lv.${rpg.pet.level}).` +
            (leveled ? ` 🎉 Pet naik ke Lv.${rpg.pet.level}!` : '')
      }
   }

   if (op === 'info' || !op) {
      if (!rpg.pet) return { ok: false, reason: 'Belum punya pet. Ketik `.pet list`.' }
      const def = RPG_PETS[rpg.pet.id]
      return {
         ok: true,
         message:
            `乂  *M Y  P E T*\n\n` +
            `   ◦ *Nama* : ${rpg.pet.name} (Lv.${rpg.pet.level})\n` +
            `   ◦ *EXP* : ${rpg.pet.exp} / ${rpg.pet.level * 100}\n` +
            `   ◦ *Hunger* : ${rpg.pet.hunger}%\n` +
            `   ◦ *Efek* : ${def?.description ?? '-'}`
      }
   }

   return { ok: false, reason: 'Subperintah pet: `list`, `adopt <id>`, `feed`, `info`.' }
}

export function claimDailyQuest(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   questNumber: number,
   now = Date.now()
): { ok: true; title: string; goldGained: number; expGained: number; levelsGained: number } | { ok: false; reason: string } {
   if (!rpg.registered) return { ok: false, reason: 'Belum punya karakter.' }
   refreshDailyCounters(rpg, now)

   const idx = questNumber - 1
   const task = rpg.quests.tasks[idx]
   if (!task) return { ok: false, reason: 'Nomor quest tidak valid.' }
   if (task.claimed) return { ok: false, reason: `Quest "${task.title}" sudah diklaim hari ini.` }
   if (task.progress < task.target) {
      return { ok: false, reason: `Quest "${task.title}" belum selesai (${task.progress}/${task.target}).` }
   }

   task.claimed = true
   const goldGained = mintGold(rpg, world, users, task.rewardGold, now, { countAction: false })
   const { expAdded, levelsGained } = grantExpAndLevelUp(rpg, task.rewardExp)
   return { ok: true, title: task.title, goldGained, expGained: expAdded, levelsGained }
}

export function createDuelChallenge(
   challengerJid: string,
   targetJid: string,
   wager: number,
   challengerRpg: RpgUserState,
   targetRpg: RpgUserState,
   now = Date.now()
): { ok: true; duel: PendingDuel } | { ok: false; reason: string } {
   if (!challengerRpg.registered) return { ok: false, reason: 'Kamu belum memulai RPG.' }
   if (!targetRpg.registered) return { ok: false, reason: 'Lawan belum memulai RPG.' }
   if (challengerJid === targetJid) return { ok: false, reason: 'Tidak bisa menantang diri sendiri.' }
   if (!Number.isSafeInteger(wager) || wager < 0 || wager > 100_000) {
      return { ok: false, reason: 'Taruhan duel harus antara 0 sampai 100.000 gold.' }
   }
   if (challengerRpg.gold < wager) return { ok: false, reason: 'Gold kamu tidak cukup untuk taruhan tersebut.' }
   if (targetRpg.gold < wager) return { ok: false, reason: 'Gold lawan tidak cukup untuk taruhan tersebut.' }

   const duel: PendingDuel = { challengerJid, targetJid, wager, createdAt: now }
   pendingDuels.set(targetJid, duel)
   return { ok: true, duel }
}

export function acceptDuelChallenge(
   targetJid: string,
   getRpgForJid: (jid: string) => RpgUserState | null,
   world: RpgWorldState,
   now = Date.now(),
   rng: RpgRng = Math.random
): {
   ok: true
   winnerJid: string
   loserJid: string
   wagerWon: number
   taxBurned: number
   rounds: number
} | { ok: false; reason: string } {
   const duel = pendingDuels.get(targetJid)
   if (!duel) return { ok: false, reason: 'Tidak ada tantangan duel aktif untukmu (atau sudah expired).' }
   pendingDuels.delete(targetJid)

   const challengerRpg = getRpgForJid(duel.challengerJid)
   const targetRpg = getRpgForJid(duel.targetJid)
   if (!challengerRpg?.registered || !targetRpg?.registered) {
      return { ok: false, reason: 'Data pemain tidak ditemukan.' }
   }
   if (challengerRpg.gold < duel.wager || targetRpg.gold < duel.wager) {
      return { ok: false, reason: 'Salah satu pemain tidak lagi memiliki gold yang cukup untuk taruhan.' }
   }

   const cStats = getEffectiveStats(challengerRpg, world)
   const tStats = getEffectiveStats(targetRpg, world)
   let cHp = challengerRpg.maxHp
   let tHp = targetRpg.maxHp
   let rounds = 0

   while (cHp > 0 && tHp > 0 && rounds < 12) {
      rounds += 1
      const cCrit = rng() < cStats.critChance ? 1.5 : 1
      tHp -= Math.max(4, Math.floor((cStats.atk - tStats.def * 0.45) * cCrit))
      if (tHp <= 0) break

      const tCrit = rng() < tStats.critChance ? 1.5 : 1
      cHp -= Math.max(4, Math.floor((tStats.atk - cStats.def * 0.45) * tCrit))
   }

   const challengerWon = tHp <= 0 || cHp >= tHp
   const winnerJid = challengerWon ? duel.challengerJid : duel.targetJid
   const loserJid = challengerWon ? duel.targetJid : duel.challengerJid
   const winnerRpg = challengerWon ? challengerRpg : targetRpg
   const loserRpg = challengerWon ? targetRpg : challengerRpg

   winnerRpg.wins += 1
   loserRpg.losses += 1
   degradeEquipment(winnerRpg, 1)
   degradeEquipment(loserRpg, 1)

   let wagerWon = 0
   let taxBurned = 0
   if (duel.wager > 0) {
      const pot = duel.wager * 2
      taxBurned = Math.max(1, Math.floor(pot * DUEL_TAX_RATE))
      loserRpg.gold -= duel.wager
      wagerWon = duel.wager - taxBurned
      winnerRpg.gold += wagerWon
      world.economy.totalBurned += taxBurned
      world.economy.taxCollected += taxBurned
      world.economy.lastUpdated = now
   }

   return { ok: true, winnerJid, loserJid, wagerWon, taxBurned, rounds }
}

export function declineDuelChallenge(targetJid: string): boolean {
   return pendingDuels.delete(targetJid)
}

export interface RpgLeaderboardEntry {
   jid: string
   name: string
   className: RpgClass
   level: number
   wealth: number
   bossDamageTotal: number
}

export function getRpgLeaderboard(
   users: readonly UserRecord[],
   mode: 'level' | 'wealth' | 'boss' = 'level',
   limit = 10
): RpgLeaderboardEntry[] {
   return users
      .filter((u) => Boolean(u.rpg?.registered))
      .map((u) => ({
         jid: u.jid,
         name: u.name || u.jid.split('@')[0],
         className: u.rpg!.className,
         level: u.rpg!.level,
         wealth: u.rpg!.gold + u.rpg!.bank,
         bossDamageTotal: u.rpg!.bossDamageTotal
      }))
      .sort((a, b) => {
         if (mode === 'wealth') return b.wealth - a.wealth || b.level - a.level
         if (mode === 'boss') return b.bossDamageTotal - a.bossDamageTotal || b.level - a.level
         return b.level - a.level || b.wealth - a.wealth
      })
      .slice(0, limit)
}
