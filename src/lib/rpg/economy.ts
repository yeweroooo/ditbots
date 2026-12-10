import type { BotDatabase, UserRecord } from '../../types/bot.js'
import { RPG_CLASSES, RPG_DAILY_QUEST_TEMPLATES, RPG_ITEMS, RPG_PETS } from './catalog.js'
import type {
   RpgBurnBucket,
   RpgClass,
   RpgEconomySnapshot,
   RpgEffectiveStats,
   RpgItemDefinition,
   RpgQuestProgress,
   RpgUserState,
   RpgWorldState
} from './types.js'

export const MAX_GOLD = 1_000_000_000
export const TRANSFER_TAX_RATE = 0.05
export const DUEL_TAX_RATE = 0.05
export const GUILD_CREATE_COST = 2_500
export const MAX_GUILDS = 200
export const MAX_GUILD_LEVEL = 10
export const MAX_UPGRADE_LEVEL = 10
export const MAX_PET_LEVEL = 20
export const DAILY_FATIGUE_THRESHOLD = 20
export const DEATH_POCKET_LOSS_RATE = 0.1

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const HP_REGEN_INTERVAL_MS = 3 * 60_000
const HP_REGEN_AMOUNT = 5
const STAMINA_REGEN_INTERVAL_MS = 2 * 60_000
const STAMINA_REGEN_AMOUNT = 4
const STARTER_PROTECTION_LEVEL = 5

export function isSafeRecordKey(key: string): boolean {
   return Boolean(key) && !FORBIDDEN_KEYS.has(key)
}

export function getDayKey(now = Date.now()): string {
   const timezone = process.env.TZ || 'Asia/Jakarta'
   try {
      return new Intl.DateTimeFormat('en-CA', {
         timeZone: timezone,
         year: 'numeric',
         month: '2-digit',
         day: '2-digit'
      }).format(new Date(now))
   } catch {
      return new Date(now).toISOString().slice(0, 10)
   }
}

export function computeBankCap(level: number): number {
   return 5_000 + Math.max(1, Math.floor(level)) * 2_500
}

export function computeExpNeeded(level: number): number {
   return Math.floor(100 * Math.pow(Math.max(1, level), 1.45))
}

export function createDailyQuests(dayKey = getDayKey()): RpgQuestProgress[] {
   return RPG_DAILY_QUEST_TEMPLATES.map((tpl) => ({
      id: tpl.id,
      type: tpl.type,
      title: tpl.title,
      target: tpl.target,
      progress: 0,
      rewardGold: tpl.rewardGold,
      rewardExp: tpl.rewardExp,
      claimed: false
   }))
}

export function createDefaultRpgUser(now = Date.now(), className: RpgClass = 'warrior'): RpgUserState {
   const cls = RPG_CLASSES[className]
   const dayKey = getDayKey(now)
   return {
      registered: false,
      className,
      level: 1,
      exp: 0,
      hp: cls.baseHp,
      maxHp: cls.baseHp,
      stamina: cls.baseStamina,
      maxStamina: cls.baseStamina,
      lastRegenAt: now,
      gold: 0,
      bank: 0,
      bankCap: computeBankCap(1),
      wins: 0,
      losses: 0,
      dungeonsCleared: 0,
      bossDamageTotal: 0,
      equipment: {
         weapon: null,
         weaponDurability: 0,
         weaponUpgrade: 0,
         armor: null,
         armorDurability: 0,
         armorUpgrade: 0
      },
      inventory: {},
      pet: null,
      guildId: null,
      quests: {
         dayKey,
         tasks: createDailyQuests(dayKey)
      },
      cooldowns: {},
      daily: {
         dayKey,
         actions: 0,
         goldEarned: 0
      }
   }
}

export function createDefaultRpgWorld(now = Date.now()): RpgWorldState {
   return {
      guilds: {},
      worldBoss: null,
      economy: {
         totalMinted: 0,
         totalBurned: 0,
         taxCollected: 0,
         shopSpent: 0,
         repairSpent: 0,
         guildBurned: 0,
         lastUpdated: now
      }
   }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
   return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function clampNonNegInt(value: unknown, fallback = 0, max = MAX_GOLD): number {
   if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
   return Math.max(0, Math.min(max, Math.floor(value)))
}

export function ensureRpgUser(user: UserRecord, now = Date.now()): RpgUserState {
   const defaults = createDefaultRpgUser(now)
   if (!isPlainObject(user.rpg)) {
      user.rpg = defaults
      return user.rpg
   }

   const r = user.rpg as unknown as Record<string, unknown>
   const className =
      typeof r.className === 'string' && r.className in RPG_CLASSES
         ? (r.className as RpgClass)
         : 'warrior'

   const level = Math.max(1, clampNonNegInt(r.level, 1, 999))
   const cls = RPG_CLASSES[className]
   const expectedMaxHp = cls.baseHp + (level - 1) * cls.hpPerLevel
   const expectedMaxStamina = cls.baseStamina + (level - 1) * cls.staminaPerLevel

   const equipRaw = isPlainObject(r.equipment) ? r.equipment : {}
   const dailyRaw = isPlainObject(r.daily) ? r.daily : {}
   const questsRaw = isPlainObject(r.quests) ? r.quests : {}

   const inventory: Record<string, number> = {}
   if (isPlainObject(r.inventory)) {
      for (const [key, qty] of Object.entries(r.inventory)) {
         if (!isSafeRecordKey(key) || !(key in RPG_ITEMS)) continue
         const cleanQty = clampNonNegInt(qty, 0, 100_000)
         if (cleanQty > 0) inventory[key] = cleanQty
      }
   }

   const cooldowns: Record<string, number> = {}
   if (isPlainObject(r.cooldowns)) {
      for (const [key, ts] of Object.entries(r.cooldowns)) {
         if (!isSafeRecordKey(key)) continue
         const cleanTs = clampNonNegInt(ts, 0, Number.MAX_SAFE_INTEGER)
         if (cleanTs > 0) cooldowns[key] = cleanTs
      }
   }

   const dayKey = getDayKey(now)
   const storedQuestDay = typeof questsRaw.dayKey === 'string' ? questsRaw.dayKey : ''
   const validTasks =
      storedQuestDay === dayKey && Array.isArray(questsRaw.tasks) && questsRaw.tasks.length > 0
         ? (questsRaw.tasks as RpgQuestProgress[])
         : createDailyQuests(dayKey)

   const storedDailyDay = typeof dailyRaw.dayKey === 'string' ? dailyRaw.dayKey : ''

   user.rpg = {
      registered: Boolean(r.registered),
      className,
      level,
      exp: clampNonNegInt(r.exp, 0, Number.MAX_SAFE_INTEGER),
      maxHp: Math.max(expectedMaxHp, clampNonNegInt(r.maxHp, expectedMaxHp, 100_000)),
      hp: Math.min(
         Math.max(expectedMaxHp, clampNonNegInt(r.maxHp, expectedMaxHp, 100_000)),
         clampNonNegInt(r.hp, expectedMaxHp, 100_000)
      ),
      maxStamina: Math.max(expectedMaxStamina, clampNonNegInt(r.maxStamina, expectedMaxStamina, 10_000)),
      stamina: Math.min(
         Math.max(expectedMaxStamina, clampNonNegInt(r.maxStamina, expectedMaxStamina, 10_000)),
         clampNonNegInt(r.stamina, expectedMaxStamina, 10_000)
      ),
      lastRegenAt: clampNonNegInt(r.lastRegenAt, now, Number.MAX_SAFE_INTEGER) || now,
      gold: clampNonNegInt(r.gold, 0, MAX_GOLD),
      bank: clampNonNegInt(r.bank, 0, computeBankCap(level)),
      bankCap: computeBankCap(level),
      wins: clampNonNegInt(r.wins, 0, 1_000_000),
      losses: clampNonNegInt(r.losses, 0, 1_000_000),
      dungeonsCleared: clampNonNegInt(r.dungeonsCleared, 0, 1_000_000),
      bossDamageTotal: clampNonNegInt(r.bossDamageTotal, 0, Number.MAX_SAFE_INTEGER),
      equipment: {
         weapon: typeof equipRaw.weapon === 'string' && equipRaw.weapon in RPG_ITEMS ? equipRaw.weapon : null,
         weaponDurability: clampNonNegInt(equipRaw.weaponDurability, 0, 1000),
         weaponUpgrade: clampNonNegInt(equipRaw.weaponUpgrade, 0, MAX_UPGRADE_LEVEL),
         armor: typeof equipRaw.armor === 'string' && equipRaw.armor in RPG_ITEMS ? equipRaw.armor : null,
         armorDurability: clampNonNegInt(equipRaw.armorDurability, 0, 1000),
         armorUpgrade: clampNonNegInt(equipRaw.armorUpgrade, 0, MAX_UPGRADE_LEVEL)
      },
      inventory,
      pet: isPlainObject(r.pet) && typeof r.pet.id === 'string' && r.pet.id in RPG_PETS
         ? {
              id: r.pet.id,
              name: typeof r.pet.name === 'string' ? r.pet.name : RPG_PETS[r.pet.id].name,
              level: Math.max(1, clampNonNegInt(r.pet.level, 1, MAX_PET_LEVEL)),
              exp: clampNonNegInt(r.pet.exp, 0, 100_000),
              hunger: Math.min(100, clampNonNegInt(r.pet.hunger, 100, 100))
           }
         : null,
      guildId: typeof r.guildId === 'string' && isSafeRecordKey(r.guildId) ? r.guildId : null,
      quests: {
         dayKey,
         tasks: validTasks
      },
      cooldowns,
      daily:
         storedDailyDay === dayKey
            ? {
                 dayKey,
                 actions: clampNonNegInt(dailyRaw.actions, 0, 100_000),
                 goldEarned: clampNonNegInt(dailyRaw.goldEarned, 0, MAX_GOLD)
              }
            : { dayKey, actions: 0, goldEarned: 0 }
   }

   return user.rpg
}

export function ensureRpgWorld(db: Pick<BotDatabase, 'rpg'>, now = Date.now()): RpgWorldState {
   if (!isPlainObject(db.rpg)) {
      db.rpg = createDefaultRpgWorld(now)
      return db.rpg
   }

   const w = db.rpg as unknown as Record<string, unknown>
   const guilds: RpgWorldState['guilds'] = {}
   if (isPlainObject(w.guilds)) {
      for (const [id, rawGuild] of Object.entries(w.guilds)) {
         if (!isSafeRecordKey(id) || !isPlainObject(rawGuild)) continue
         const name = typeof rawGuild.name === 'string' ? rawGuild.name.trim() : ''
         const leaderJid = typeof rawGuild.leaderJid === 'string' ? rawGuild.leaderJid : ''
         if (!name || !leaderJid) continue
         const members = Array.isArray(rawGuild.members)
            ? rawGuild.members.filter((m): m is string => typeof m === 'string')
            : [leaderJid]
         guilds[id] = {
            id,
            name,
            leaderJid,
            members: [...new Set(members)],
            level: Math.max(1, clampNonNegInt(rawGuild.level, 1, MAX_GUILD_LEVEL)),
            treasury: clampNonNegInt(rawGuild.treasury, 0, MAX_GOLD),
            createdAt: clampNonNegInt(rawGuild.createdAt, now, Number.MAX_SAFE_INTEGER)
         }
      }
   }

   const ecoRaw = isPlainObject(w.economy) ? w.economy : {}
   db.rpg = {
      guilds,
      worldBoss: isPlainObject(w.worldBoss) ? (w.worldBoss as unknown as RpgWorldState['worldBoss']) : null,
      economy: {
         totalMinted: clampNonNegInt(ecoRaw.totalMinted, 0, Number.MAX_SAFE_INTEGER),
         totalBurned: clampNonNegInt(ecoRaw.totalBurned, 0, Number.MAX_SAFE_INTEGER),
         taxCollected: clampNonNegInt(ecoRaw.taxCollected, 0, Number.MAX_SAFE_INTEGER),
         shopSpent: clampNonNegInt(ecoRaw.shopSpent, 0, Number.MAX_SAFE_INTEGER),
         repairSpent: clampNonNegInt(ecoRaw.repairSpent, 0, Number.MAX_SAFE_INTEGER),
         guildBurned: clampNonNegInt(ecoRaw.guildBurned, 0, Number.MAX_SAFE_INTEGER),
         lastUpdated: clampNonNegInt(ecoRaw.lastUpdated, now, Number.MAX_SAFE_INTEGER) || now
      }
   }

   return db.rpg
}

export function hasRpgProgress(user: UserRecord): boolean {
   const rpg = user.rpg
   if (!rpg) return false
   return Boolean(
      rpg.registered ||
         rpg.level > 1 ||
         rpg.exp > 0 ||
         rpg.gold > 0 ||
         rpg.bank > 0 ||
         rpg.guildId ||
         rpg.pet ||
         Object.keys(rpg.inventory ?? {}).length > 0
   )
}

export function computeEconomySnapshot(
   users: readonly UserRecord[],
   world: RpgWorldState
): RpgEconomySnapshot {
   let activePlayers = 0
   let circulatingGold = 0
   let totalLevels = 0

   for (const user of users) {
      const rpg = user.rpg
      if (!rpg?.registered) continue
      activePlayers += 1
      circulatingGold += Math.max(0, rpg.gold) + Math.max(0, rpg.bank)
      totalLevels += Math.max(1, rpg.level)
   }

   const avgLevel = activePlayers > 0 ? totalLevels / activePlayers : 1
   const targetWealth = Math.round(2_500 * avgLevel)
   const avgWealth = activePlayers > 0 ? Math.round(circulatingGold / activePlayers) : 0
   const inflationRatio = targetWealth > 0 ? avgWealth / targetWealth : 1

   const faucetMultiplier =
      inflationRatio <= 1
         ? 1
         : Number(Math.max(0.55, 1 / (1 + 0.35 * (inflationRatio - 1))).toFixed(3))

   const priceMultiplier =
      inflationRatio <= 1
         ? 1
         : Number(Math.min(1.6, 1 + 0.25 * (inflationRatio - 1)).toFixed(3))

   return {
      activePlayers,
      circulatingGold,
      avgWealth,
      targetWealth,
      inflationRatio: Number(inflationRatio.toFixed(3)),
      faucetMultiplier,
      priceMultiplier,
      totalMinted: world.economy.totalMinted,
      totalBurned: world.economy.totalBurned,
      netSupply: Math.max(0, world.economy.totalMinted - world.economy.totalBurned)
   }
}

export function getDynamicBuyPrice(
   item: RpgItemDefinition,
   snapshot: RpgEconomySnapshot
): number | null {
   if (item.buyPrice === null) return null
   return Math.max(1, Math.ceil(item.buyPrice * snapshot.priceMultiplier))
}

export function refreshDailyCounters(rpg: RpgUserState, now = Date.now()): void {
   const dayKey = getDayKey(now)
   if (rpg.daily.dayKey !== dayKey) {
      rpg.daily = { dayKey, actions: 0, goldEarned: 0 }
   }
   if (rpg.quests.dayKey !== dayKey) {
      rpg.quests = { dayKey, tasks: createDailyQuests(dayKey) }
   }
}

export function mintGold(
   rpg: RpgUserState,
   world: RpgWorldState,
   users: readonly UserRecord[],
   rawAmount: number,
   now = Date.now(),
   options: { bypassDampener?: boolean; countAction?: boolean } = {}
): number {
   const cleanBase = Math.max(0, Math.floor(rawAmount))
   if (cleanBase <= 0) return 0

   refreshDailyCounters(rpg, now)
   if (options.countAction !== false) {
      rpg.daily.actions += 1
   }

   const snapshot = computeEconomySnapshot(users, world)
   const starterProtected = rpg.level < STARTER_PROTECTION_LEVEL || options.bypassDampener === true
   const macroFactor = starterProtected ? 1 : snapshot.faucetMultiplier
   const fatigueFactor = rpg.daily.actions > DAILY_FATIGUE_THRESHOLD ? 0.5 : 1

   const adjusted = Math.max(1, Math.floor(cleanBase * macroFactor * fatigueFactor))
   const room = Math.max(0, MAX_GOLD - rpg.gold)
   const minted = Math.min(room, adjusted)

   rpg.gold += minted
   rpg.daily.goldEarned = Math.min(MAX_GOLD, rpg.daily.goldEarned + minted)
   world.economy.totalMinted += minted
   world.economy.lastUpdated = now
   return minted
}

export function burnGold(
   rpg: RpgUserState,
   world: RpgWorldState,
   amount: number,
   bucket: RpgBurnBucket,
   now = Date.now()
): boolean {
   if (!Number.isSafeInteger(amount) || amount <= 0) return false
   if (rpg.gold < amount) return false

   rpg.gold -= amount
   world.economy.totalBurned += amount
   world.economy.lastUpdated = now
   if (bucket === 'tax') world.economy.taxCollected += amount
   else if (bucket === 'shop') world.economy.shopSpent += amount
   else if (bucket === 'repair') world.economy.repairSpent += amount
   else if (bucket === 'guild') world.economy.guildBurned += amount
   return true
}

export function depositBank(
   rpg: RpgUserState,
   rawAmount: number | 'all'
): { ok: true; deposited: number } | { ok: false; reason: string } {
   const room = Math.max(0, rpg.bankCap - rpg.bank)
   if (room <= 0) {
      return { ok: false, reason: `Bank penuh (kapasitas ${rpg.bankCap} gold). Naikkan level untuk memperbesar kapasitas.` }
   }

   const requested = rawAmount === 'all' ? Math.min(rpg.gold, room) : rawAmount
   if (!Number.isSafeInteger(requested) || requested <= 0) {
      return { ok: false, reason: 'Jumlah deposit harus bilangan bulat positif.' }
   }
   if (requested > rpg.gold) {
      return { ok: false, reason: `Gold tidak cukup (dimiliki: ${rpg.gold}).` }
   }
   if (requested > room) {
      return { ok: false, reason: `Melebihi sisa kapasitas bank (${room} gold).` }
   }

   rpg.gold -= requested
   rpg.bank += requested
   return { ok: true, deposited: requested }
}

export function withdrawBank(
   rpg: RpgUserState,
   rawAmount: number | 'all'
): { ok: true; withdrawn: number } | { ok: false; reason: string } {
   const requested = rawAmount === 'all' ? rpg.bank : rawAmount
   if (!Number.isSafeInteger(requested) || requested <= 0) {
      return { ok: false, reason: 'Jumlah penarikan harus bilangan bulat positif.' }
   }
   if (requested > rpg.bank) {
      return { ok: false, reason: `Saldo bank tidak cukup (saldo: ${rpg.bank}).` }
   }
   const pocketRoom = Math.max(0, MAX_GOLD - rpg.gold)
   if (requested > pocketRoom) {
      return { ok: false, reason: 'Kantong gold sudah mencapai batas maksimum.' }
   }

   rpg.bank -= requested
   rpg.gold += requested
   return { ok: true, withdrawn: requested }
}

export function transferGold(
   senderRpg: RpgUserState,
   targetRpg: RpgUserState,
   world: RpgWorldState,
   amount: number,
   now = Date.now()
): { ok: true; sent: number; tax: number; received: number } | { ok: false; reason: string } {
   if (!Number.isSafeInteger(amount) || amount < 20) {
      return { ok: false, reason: 'Minimal transfer adalah 20 gold.' }
   }
   if (senderRpg === targetRpg) {
      return { ok: false, reason: 'Tidak bisa transfer ke diri sendiri.' }
   }
   if (!targetRpg.registered) {
      return { ok: false, reason: 'Pemain tujuan belum memulai RPG (.rpgstart).' }
   }
   if (senderRpg.gold < amount) {
      return { ok: false, reason: `Gold tidak cukup (dimiliki: ${senderRpg.gold}).` }
   }

   const tax = Math.max(1, Math.floor(amount * TRANSFER_TAX_RATE))
   const received = amount - tax
   if (targetRpg.gold + received > MAX_GOLD) {
      return { ok: false, reason: 'Gold pemain tujuan sudah mencapai batas maksimum.' }
   }

   senderRpg.gold -= amount
   targetRpg.gold += received
   world.economy.totalBurned += tax
   world.economy.taxCollected += tax
   world.economy.lastUpdated = now

   return { ok: true, sent: amount, tax, received }
}

export function applyPassiveRegen(rpg: RpgUserState, now = Date.now()): void {
   if (!rpg.registered) return
   const last = rpg.lastRegenAt || now
   const elapsed = Math.max(0, now - last)
   if (elapsed < STAMINA_REGEN_INTERVAL_MS) return

   const hpTicks = Math.floor(elapsed / HP_REGEN_INTERVAL_MS)
   const stamTicks = Math.floor(elapsed / STAMINA_REGEN_INTERVAL_MS)
   if (hpTicks <= 0 && stamTicks <= 0) return

   if (hpTicks > 0 && rpg.hp < rpg.maxHp) {
      rpg.hp = Math.min(rpg.maxHp, rpg.hp + hpTicks * HP_REGEN_AMOUNT)
   }
   if (stamTicks > 0 && rpg.stamina < rpg.maxStamina) {
      rpg.stamina = Math.min(rpg.maxStamina, rpg.stamina + stamTicks * STAMINA_REGEN_AMOUNT)
   }

   rpg.lastRegenAt = now
}

export function grantExpAndLevelUp(
   rpg: RpgUserState,
   rawExp: number
): { expAdded: number; levelsGained: number } {
   const expAdded = Math.max(0, Math.floor(rawExp))
   rpg.exp += expAdded
   let levelsGained = 0

   const cls = RPG_CLASSES[rpg.className]
   while (rpg.exp >= computeExpNeeded(rpg.level) && rpg.level < 999) {
      rpg.exp -= computeExpNeeded(rpg.level)
      rpg.level += 1
      levelsGained += 1
      rpg.maxHp = cls.baseHp + (rpg.level - 1) * cls.hpPerLevel
      rpg.maxStamina = cls.baseStamina + (rpg.level - 1) * cls.staminaPerLevel
      rpg.hp = rpg.maxHp
      rpg.stamina = rpg.maxStamina
      rpg.bankCap = computeBankCap(rpg.level)
   }

   return { expAdded, levelsGained }
}

export function getEffectiveStats(rpg: RpgUserState, world: RpgWorldState): RpgEffectiveStats {
   const cls = RPG_CLASSES[rpg.className]
   let atk = cls.baseAtk + (rpg.level - 1) * cls.atkPerLevel
   let def = cls.baseDef + (rpg.level - 1) * cls.defPerLevel
   let critChance = cls.baseCrit
   const lootBonus = cls.lootBonus

   const weaponItem = rpg.equipment.weapon ? RPG_ITEMS[rpg.equipment.weapon] : undefined
   const weaponBroken = Boolean(weaponItem && rpg.equipment.weaponDurability <= 0)
   if (weaponItem) {
      const upgradeAtk = rpg.equipment.weaponUpgrade * 3
      const rawAtk = (weaponItem.atk ?? 0) + upgradeAtk
      atk += weaponBroken ? Math.floor(rawAtk * 0.5) : rawAtk
      critChance += weaponBroken ? 0 : (weaponItem.crit ?? 0)
   }

   const armorItem = rpg.equipment.armor ? RPG_ITEMS[rpg.equipment.armor] : undefined
   const armorBroken = Boolean(armorItem && rpg.equipment.armorDurability <= 0)
   if (armorItem) {
      const upgradeDef = rpg.equipment.armorUpgrade * 2
      const rawDef = (armorItem.def ?? 0) + upgradeDef
      def += armorBroken ? Math.floor(rawDef * 0.5) : rawDef
      atk += armorBroken ? 0 : (armorItem.atk ?? 0)
   }

   let expBonus = 0
   let goldBonus = lootBonus
   if (rpg.pet && rpg.pet.id in RPG_PETS && rpg.pet.hunger > 0) {
      const petDef = RPG_PETS[rpg.pet.id]
      atk += petDef.atkBonusPerLevel * rpg.pet.level
      def += petDef.defBonusPerLevel * rpg.pet.level
      expBonus += (petDef.expBonusPctPerLevel * rpg.pet.level) / 100
      goldBonus += (petDef.goldBonusPctPerLevel * rpg.pet.level) / 100
   }

   let guildBonusPct = 0
   if (rpg.guildId && world.guilds[rpg.guildId]) {
      guildBonusPct = Math.min(20, world.guilds[rpg.guildId].level * 2)
      atk = Math.floor(atk * (1 + guildBonusPct / 100))
      def = Math.floor(def * (1 + guildBonusPct / 100))
   }

   return {
      atk,
      def,
      critChance: Math.min(0.65, critChance),
      lootBonus,
      expBonus,
      goldBonus,
      guildBonusPct,
      weaponBroken,
      armorBroken
   }
}

export function degradeEquipment(rpg: RpgUserState, wear: number): void {
   const amount = Math.max(0, Math.floor(wear))
   if (amount === 0) return
   if (rpg.equipment.weapon) {
      rpg.equipment.weaponDurability = Math.max(0, rpg.equipment.weaponDurability - amount)
   }
   if (rpg.equipment.armor) {
      rpg.equipment.armorDurability = Math.max(0, rpg.equipment.armorDurability - amount)
   }
}

export function addInventoryItem(rpg: RpgUserState, itemId: string, qty = 1): boolean {
   if (!isSafeRecordKey(itemId) || !(itemId in RPG_ITEMS)) return false
   if (!Number.isSafeInteger(qty) || qty <= 0) return false
   const current = rpg.inventory[itemId] ?? 0
   rpg.inventory[itemId] = Math.min(100_000, current + qty)
   return true
}

export function removeInventoryItem(rpg: RpgUserState, itemId: string, qty = 1): boolean {
   if (!isSafeRecordKey(itemId) || !Number.isSafeInteger(qty) || qty <= 0) return false
   const current = rpg.inventory[itemId] ?? 0
   if (current < qty) return false
   const remaining = current - qty
   if (remaining === 0) delete rpg.inventory[itemId]
   else rpg.inventory[itemId] = remaining
   return true
}

export function getCooldownRemainingMs(
   rpg: RpgUserState,
   key: string,
   cooldownMs: number,
   now = Date.now()
): number {
   if (!isSafeRecordKey(key)) return 0
   const last = rpg.cooldowns[key] ?? 0
   const remaining = last + cooldownMs - now
   return remaining > 0 ? remaining : 0
}

export function setCooldown(rpg: RpgUserState, key: string, now = Date.now()): void {
   if (!isSafeRecordKey(key)) return
   rpg.cooldowns[key] = now
}
