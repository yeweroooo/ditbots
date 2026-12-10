export type RpgClass = 'warrior' | 'mage' | 'rogue' | 'paladin'
export type RpgEquipmentSlot = 'weapon' | 'armor'
export type RpgItemCategory = 'consumable' | 'material' | 'weapon' | 'armor'
export type RpgQuestType = 'hunt' | 'adventure' | 'dungeon' | 'boss' | 'craft'
export type RpgBurnBucket = 'tax' | 'shop' | 'repair' | 'guild' | 'other'
export type RpgRng = () => number

export interface RpgClassDefinition {
   readonly id: RpgClass
   readonly name: string
   readonly description: string
   readonly baseHp: number
   readonly hpPerLevel: number
   readonly baseStamina: number
   readonly staminaPerLevel: number
   readonly baseAtk: number
   readonly atkPerLevel: number
   readonly baseDef: number
   readonly defPerLevel: number
   readonly baseCrit: number
   readonly lootBonus: number
   readonly starterWeapon: string
   readonly starterArmor: string
}

export interface RpgItemDefinition {
   readonly id: string
   readonly name: string
   readonly category: RpgItemCategory
   readonly buyPrice: number | null
   readonly sellPrice: number
   readonly atk?: number
   readonly def?: number
   readonly crit?: number
   readonly maxDurability?: number
   readonly healHp?: number
   readonly restoreStamina?: number
   readonly minLevel?: number
   readonly description: string
}

export interface RpgCraftRecipe {
   readonly outputId: string
   readonly outputQty: number
   readonly goldCost: number
   readonly ingredients: Readonly<Record<string, number>>
}

export interface RpgPetDefinition {
   readonly id: string
   readonly name: string
   readonly adoptCost: number
   readonly atkBonusPerLevel: number
   readonly defBonusPerLevel: number
   readonly expBonusPctPerLevel: number
   readonly goldBonusPctPerLevel: number
   readonly description: string
}

export interface RpgMonsterDefinition {
   readonly id: string
   readonly name: string
   readonly minLevel: number
   readonly hp: number
   readonly atk: number
   readonly def: number
   readonly goldMin: number
   readonly goldMax: number
   readonly expReward: number
   readonly drops: ReadonlyArray<{ readonly itemId: string; readonly chance: number }>
}

export interface RpgDungeonDefinition {
   readonly id: string
   readonly name: string
   readonly minLevel: number
   readonly staminaCost: number
   readonly keyRequired: boolean
   readonly waves: number
   readonly bossName: string
   readonly bossHp: number
   readonly bossAtk: number
   readonly bossDef: number
   readonly goldReward: number
   readonly expReward: number
   readonly guaranteedDrops: ReadonlyArray<{ readonly itemId: string; readonly qty: number }>
   readonly bonusDrops: ReadonlyArray<{ readonly itemId: string; readonly chance: number }>
}

export interface RpgWorldBossTemplate {
   readonly id: string
   readonly name: string
   readonly level: number
   readonly maxHp: number
   readonly atk: number
   readonly rewardPoolGold: number
   readonly rewardPoolExp: number
}

export interface RpgQuestTemplate {
   readonly id: string
   readonly type: RpgQuestType
   readonly title: string
   readonly target: number
   readonly rewardGold: number
   readonly rewardExp: number
}

export interface RpgEquipmentState {
   weapon: string | null
   weaponDurability: number
   weaponUpgrade: number
   armor: string | null
   armorDurability: number
   armorUpgrade: number
}

export interface RpgPetState {
   id: string
   name: string
   level: number
   exp: number
   hunger: number
}

export interface RpgQuestProgress {
   id: string
   type: RpgQuestType
   title: string
   target: number
   progress: number
   rewardGold: number
   rewardExp: number
   claimed: boolean
}

export interface RpgUserState {
   registered: boolean
   className: RpgClass
   level: number
   exp: number
   hp: number
   maxHp: number
   stamina: number
   maxStamina: number
   lastRegenAt: number
   gold: number
   bank: number
   bankCap: number
   wins: number
   losses: number
   dungeonsCleared: number
   bossDamageTotal: number
   equipment: RpgEquipmentState
   inventory: Record<string, number>
   pet: RpgPetState | null
   guildId: string | null
   quests: {
      dayKey: string
      tasks: RpgQuestProgress[]
   }
   cooldowns: Record<string, number>
   daily: {
      dayKey: string
      actions: number
      goldEarned: number
   }
}

export interface RpgGuild {
   id: string
   name: string
   leaderJid: string
   members: string[]
   level: number
   treasury: number
   createdAt: number
}

export interface RpgWorldBoss {
   id: string
   name: string
   level: number
   hp: number
   maxHp: number
   atk: number
   rewardPoolGold: number
   rewardPoolExp: number
   contributors: Record<string, number>
   spawnedAt: number
   defeatedAt: number | null
   respawnAt: number
}

export interface RpgEconomyLedger {
   totalMinted: number
   totalBurned: number
   taxCollected: number
   shopSpent: number
   repairSpent: number
   guildBurned: number
   lastUpdated: number
}

export interface RpgWorldState {
   guilds: Record<string, RpgGuild>
   worldBoss: RpgWorldBoss | null
   economy: RpgEconomyLedger
}

export interface RpgEconomySnapshot {
   activePlayers: number
   circulatingGold: number
   avgWealth: number
   targetWealth: number
   inflationRatio: number
   faucetMultiplier: number
   priceMultiplier: number
   totalMinted: number
   totalBurned: number
   netSupply: number
}

export interface RpgEffectiveStats {
   atk: number
   def: number
   critChance: number
   lootBonus: number
   expBonus: number
   goldBonus: number
   guildBonusPct: number
   weaponBroken: boolean
   armorBroken: boolean
}
