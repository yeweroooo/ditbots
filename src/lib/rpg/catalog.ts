import type {
   RpgClass,
   RpgClassDefinition,
   RpgCraftRecipe,
   RpgDungeonDefinition,
   RpgItemDefinition,
   RpgMonsterDefinition,
   RpgPetDefinition,
   RpgQuestTemplate,
   RpgWorldBossTemplate
} from './types.js'

export const RPG_CLASSES: Readonly<Record<RpgClass, RpgClassDefinition>> = Object.freeze({
   warrior: {
      id: 'warrior',
      name: 'Warrior',
      description: 'HP dan DEF tinggi, cocok untuk dungeon dan world boss.',
      baseHp: 140,
      hpPerLevel: 24,
      baseStamina: 90,
      staminaPerLevel: 5,
      baseAtk: 16,
      atkPerLevel: 4,
      baseDef: 12,
      defPerLevel: 3,
      baseCrit: 0.08,
      lootBonus: 0,
      starterWeapon: 'wooden_sword',
      starterArmor: 'leather_armor'
   },
   mage: {
      id: 'mage',
      name: 'Mage',
      description: 'ATK dan stamina tertinggi untuk burst damage.',
      baseHp: 100,
      hpPerLevel: 16,
      baseStamina: 120,
      staminaPerLevel: 8,
      baseAtk: 22,
      atkPerLevel: 5,
      baseDef: 7,
      defPerLevel: 2,
      baseCrit: 0.12,
      lootBonus: 0.05,
      starterWeapon: 'arcane_staff',
      starterArmor: 'mystic_robe'
   },
   rogue: {
      id: 'rogue',
      name: 'Rogue',
      description: 'Critical hit tinggi dan bonus loot gold ekstra.',
      baseHp: 110,
      hpPerLevel: 18,
      baseStamina: 105,
      staminaPerLevel: 6,
      baseAtk: 18,
      atkPerLevel: 4,
      baseDef: 8,
      defPerLevel: 2,
      baseCrit: 0.22,
      lootBonus: 0.15,
      starterWeapon: 'shadow_dagger',
      starterArmor: 'leather_armor'
   },
   paladin: {
      id: 'paladin',
      name: 'Paladin',
      description: 'Stat seimbang dengan ketahanan bertahan yang kuat.',
      baseHp: 130,
      hpPerLevel: 22,
      baseStamina: 100,
      staminaPerLevel: 6,
      baseAtk: 15,
      atkPerLevel: 4,
      baseDef: 14,
      defPerLevel: 3,
      baseCrit: 0.07,
      lootBonus: 0.05,
      starterWeapon: 'wooden_sword',
      starterArmor: 'iron_plate'
   }
})

// Sell price is strictly <= 55% of buyPrice so shop buy/sell arbitrage is impossible.
export const RPG_ITEMS: Readonly<Record<string, RpgItemDefinition>> = Object.freeze({
   potion_hp: {
      id: 'potion_hp',
      name: 'HP Potion',
      category: 'consumable',
      buyPrice: 120,
      sellPrice: 55,
      healHp: 60,
      description: 'Memulihkan +60 HP.'
   },
   potion_hi: {
      id: 'potion_hi',
      name: 'High Potion',
      category: 'consumable',
      buyPrice: 320,
      sellPrice: 150,
      healHp: 160,
      description: 'Memulihkan +160 HP.'
   },
   elixir_stamina: {
      id: 'elixir_stamina',
      name: 'Stamina Elixir',
      category: 'consumable',
      buyPrice: 180,
      sellPrice: 80,
      restoreStamina: 50,
      description: 'Memulihkan +50 Stamina.'
   },
   pet_food: {
      id: 'pet_food',
      name: 'Pet Food',
      category: 'consumable',
      buyPrice: 150,
      sellPrice: 65,
      description: 'Makanan untuk menaikkan EXP & kenyang pet.'
   },
   dungeon_key: {
      id: 'dungeon_key',
      name: 'Dungeon Key',
      category: 'consumable',
      buyPrice: 450,
      sellPrice: 180,
      description: 'Kunci untuk masuk ke dungeon tier tinggi.'
   },
   wood: {
      id: 'wood',
      name: 'Ancient Wood',
      category: 'material',
      buyPrice: null,
      sellPrice: 25,
      description: 'Kayu keras bahan crafting.'
   },
   iron_ore: {
      id: 'iron_ore',
      name: 'Iron Ore',
      category: 'material',
      buyPrice: null,
      sellPrice: 60,
      description: 'Bijih besi untuk senjata, armor, & repair.'
   },
   crystal: {
      id: 'crystal',
      name: 'Mana Crystal',
      category: 'material',
      buyPrice: null,
      sellPrice: 140,
      description: 'Kristal langka untuk crafting & upgrade tingkat lanjut.'
   },
   monster_fang: {
      id: 'monster_fang',
      name: 'Monster Fang',
      category: 'material',
      buyPrice: null,
      sellPrice: 95,
      description: 'Taring monster buruan.'
   },
   dragon_scale: {
      id: 'dragon_scale',
      name: 'Dragon Scale',
      category: 'material',
      buyPrice: null,
      sellPrice: 350,
      description: 'Sisik naga langka dari Dungeon & World Boss.'
   },
   wooden_sword: {
      id: 'wooden_sword',
      name: 'Wooden Sword',
      category: 'weapon',
      buyPrice: 200,
      sellPrice: 90,
      atk: 8,
      crit: 0.02,
      maxDurability: 50,
      minLevel: 1,
      description: 'Pedang kayu dasar (+8 ATK).'
   },
   iron_blade: {
      id: 'iron_blade',
      name: 'Iron Blade',
      category: 'weapon',
      buyPrice: 900,
      sellPrice: 400,
      atk: 20,
      crit: 0.04,
      maxDurability: 90,
      minLevel: 3,
      description: 'Pedang besi kokoh (+20 ATK).'
   },
   arcane_staff: {
      id: 'arcane_staff',
      name: 'Arcane Staff',
      category: 'weapon',
      buyPrice: 950,
      sellPrice: 420,
      atk: 22,
      crit: 0.06,
      maxDurability: 85,
      minLevel: 1,
      description: 'Tongkat sihir (+22 ATK, +6% CRIT).'
   },
   shadow_dagger: {
      id: 'shadow_dagger',
      name: 'Shadow Dagger',
      category: 'weapon',
      buyPrice: 950,
      sellPrice: 420,
      atk: 17,
      crit: 0.14,
      maxDurability: 85,
      minLevel: 1,
      description: 'Belati cepat (+17 ATK, +14% CRIT).'
   },
   dragon_slayer: {
      id: 'dragon_slayer',
      name: 'Dragon Slayer',
      category: 'weapon',
      buyPrice: null,
      sellPrice: 1800,
      atk: 45,
      crit: 0.12,
      maxDurability: 140,
      minLevel: 10,
      description: 'Senjata legendaris hasil craft (+45 ATK, +12% CRIT).'
   },
   leather_armor: {
      id: 'leather_armor',
      name: 'Leather Armor',
      category: 'armor',
      buyPrice: 220,
      sellPrice: 100,
      def: 7,
      maxDurability: 55,
      minLevel: 1,
      description: 'Pelindung kulit ringan (+7 DEF).'
   },
   iron_plate: {
      id: 'iron_plate',
      name: 'Iron Plate',
      category: 'armor',
      buyPrice: 980,
      sellPrice: 440,
      def: 18,
      maxDurability: 95,
      minLevel: 3,
      description: 'Armor plat besi (+18 DEF).'
   },
   mystic_robe: {
      id: 'mystic_robe',
      name: 'Mystic Robe',
      category: 'armor',
      buyPrice: 880,
      sellPrice: 390,
      def: 12,
      atk: 4,
      maxDurability: 80,
      minLevel: 1,
      description: 'Jubah penyihir (+12 DEF, +4 ATK).'
   },
   dragon_mail: {
      id: 'dragon_mail',
      name: 'Dragon Mail',
      category: 'armor',
      buyPrice: null,
      sellPrice: 1900,
      def: 38,
      maxDurability: 150,
      minLevel: 10,
      description: 'Armor sisik naga hasil craft (+38 DEF).'
   }
})

export const RPG_RECIPES: Readonly<Record<string, RpgCraftRecipe>> = Object.freeze({
   potion_hi: {
      outputId: 'potion_hi',
      outputQty: 1,
      goldCost: 60,
      ingredients: { potion_hp: 2, crystal: 1 }
   },
   elixir_stamina: {
      outputId: 'elixir_stamina',
      outputQty: 1,
      goldCost: 50,
      ingredients: { wood: 2, crystal: 1 }
   },
   dungeon_key: {
      outputId: 'dungeon_key',
      outputQty: 1,
      goldCost: 150,
      ingredients: { iron_ore: 3, crystal: 1 }
   },
   iron_blade: {
      outputId: 'iron_blade',
      outputQty: 1,
      goldCost: 250,
      ingredients: { wood: 3, iron_ore: 5 }
   },
   arcane_staff: {
      outputId: 'arcane_staff',
      outputQty: 1,
      goldCost: 280,
      ingredients: { wood: 4, crystal: 3 }
   },
   shadow_dagger: {
      outputId: 'shadow_dagger',
      outputQty: 1,
      goldCost: 280,
      ingredients: { iron_ore: 3, monster_fang: 4 }
   },
   iron_plate: {
      outputId: 'iron_plate',
      outputQty: 1,
      goldCost: 300,
      ingredients: { iron_ore: 6, monster_fang: 2 }
   },
   dragon_slayer: {
      outputId: 'dragon_slayer',
      outputQty: 1,
      goldCost: 1500,
      ingredients: { iron_ore: 8, crystal: 4, dragon_scale: 3 }
   },
   dragon_mail: {
      outputId: 'dragon_mail',
      outputQty: 1,
      goldCost: 1600,
      ingredients: { iron_ore: 10, crystal: 3, dragon_scale: 4 }
   }
})

export const RPG_PETS: Readonly<Record<string, RpgPetDefinition>> = Object.freeze({
   wolf: {
      id: 'wolf',
      name: 'Shadow Wolf',
      adoptCost: 1200,
      atkBonusPerLevel: 3,
      defBonusPerLevel: 1,
      expBonusPctPerLevel: 0,
      goldBonusPctPerLevel: 0,
      description: 'Menambah +3 ATK dan +1 DEF per level pet.'
   },
   owl: {
      id: 'owl',
      name: 'Arcane Owl',
      adoptCost: 1400,
      atkBonusPerLevel: 1,
      defBonusPerLevel: 0,
      expBonusPctPerLevel: 3,
      goldBonusPctPerLevel: 0,
      description: 'Menambah +3% EXP bonus dan +1 ATK per level pet.'
   },
   slime: {
      id: 'slime',
      name: 'Golden Slime',
      adoptCost: 1500,
      atkBonusPerLevel: 0,
      defBonusPerLevel: 1,
      expBonusPctPerLevel: 0,
      goldBonusPctPerLevel: 3,
      description: 'Menambah +3% Gold bonus dan +1 DEF per level pet.'
   },
   phoenix: {
      id: 'phoenix',
      name: 'Ember Phoenix',
      adoptCost: 2400,
      atkBonusPerLevel: 2,
      defBonusPerLevel: 2,
      expBonusPctPerLevel: 2,
      goldBonusPctPerLevel: 1,
      description: 'Pet langka: +2 ATK/DEF, +2% EXP, +1% Gold per level.'
   }
})

export const RPG_MONSTERS: readonly RpgMonsterDefinition[] = Object.freeze([
   {
      id: 'slime',
      name: 'Forest Slime',
      minLevel: 1,
      hp: 45,
      atk: 9,
      def: 2,
      goldMin: 40,
      goldMax: 75,
      expReward: 28,
      drops: [
         { itemId: 'wood', chance: 0.45 },
         { itemId: 'potion_hp', chance: 0.2 }
      ]
   },
   {
      id: 'goblin',
      name: 'Goblin Raider',
      minLevel: 1,
      hp: 65,
      atk: 13,
      def: 4,
      goldMin: 60,
      goldMax: 110,
      expReward: 42,
      drops: [
         { itemId: 'wood', chance: 0.4 },
         { itemId: 'iron_ore', chance: 0.35 }
      ]
   },
   {
      id: 'wolf',
      name: 'Dire Wolf',
      minLevel: 3,
      hp: 95,
      atk: 18,
      def: 7,
      goldMin: 95,
      goldMax: 165,
      expReward: 68,
      drops: [
         { itemId: 'monster_fang', chance: 0.55 },
         { itemId: 'iron_ore', chance: 0.3 }
      ]
   },
   {
      id: 'orc',
      name: 'Orc Brute',
      minLevel: 6,
      hp: 150,
      atk: 26,
      def: 12,
      goldMin: 150,
      goldMax: 250,
      expReward: 110,
      drops: [
         { itemId: 'iron_ore', chance: 0.55 },
         { itemId: 'monster_fang', chance: 0.4 },
         { itemId: 'crystal', chance: 0.2 }
      ]
   },
   {
      id: 'wraith',
      name: 'Crypt Wraith',
      minLevel: 10,
      hp: 210,
      atk: 34,
      def: 15,
      goldMin: 220,
      goldMax: 360,
      expReward: 165,
      drops: [
         { itemId: 'crystal', chance: 0.5 },
         { itemId: 'potion_hi', chance: 0.2 }
      ]
   },
   {
      id: 'wyvern',
      name: 'Lesser Wyvern',
      minLevel: 14,
      hp: 290,
      atk: 45,
      def: 20,
      goldMin: 320,
      goldMax: 520,
      expReward: 240,
      drops: [
         { itemId: 'dragon_scale', chance: 0.25 },
         { itemId: 'crystal', chance: 0.55 }
      ]
   }
])

export const RPG_DUNGEONS: Readonly<Record<string, RpgDungeonDefinition>> = Object.freeze({
   goblin_cave: {
      id: 'goblin_cave',
      name: 'Goblin Cave',
      minLevel: 1,
      staminaCost: 25,
      keyRequired: false,
      waves: 3,
      bossName: 'Goblin Chieftain',
      bossHp: 140,
      bossAtk: 20,
      bossDef: 6,
      goldReward: 260,
      expReward: 150,
      guaranteedDrops: [
         { itemId: 'iron_ore', qty: 2 },
         { itemId: 'wood', qty: 2 }
      ],
      bonusDrops: [
         { itemId: 'crystal', chance: 0.3 },
         { itemId: 'dungeon_key', chance: 0.2 }
      ]
   },
   crypt_undead: {
      id: 'crypt_undead',
      name: 'Crypt of the Undead',
      minLevel: 5,
      staminaCost: 30,
      keyRequired: false,
      waves: 3,
      bossName: 'Lich Warden',
      bossHp: 260,
      bossAtk: 34,
      bossDef: 14,
      goldReward: 520,
      expReward: 320,
      guaranteedDrops: [
         { itemId: 'crystal', qty: 2 },
         { itemId: 'monster_fang', qty: 2 }
      ],
      bonusDrops: [
         { itemId: 'dungeon_key', chance: 0.35 },
         { itemId: 'potion_hi', chance: 0.4 }
      ]
   },
   volcano_lair: {
      id: 'volcano_lair',
      name: 'Volcano Lair',
      minLevel: 10,
      staminaCost: 35,
      keyRequired: true,
      waves: 4,
      bossName: 'Ignis Drake',
      bossHp: 440,
      bossAtk: 50,
      bossDef: 22,
      goldReward: 1100,
      expReward: 650,
      guaranteedDrops: [
         { itemId: 'dragon_scale', qty: 1 },
         { itemId: 'crystal', qty: 3 }
      ],
      bonusDrops: [
         { itemId: 'dragon_scale', chance: 0.45 },
         { itemId: 'iron_ore', chance: 0.7 }
      ]
   },
   abyss_citadel: {
      id: 'abyss_citadel',
      name: 'Abyss Citadel',
      minLevel: 16,
      staminaCost: 40,
      keyRequired: true,
      waves: 4,
      bossName: 'Abyssal Overlord',
      bossHp: 680,
      bossAtk: 68,
      bossDef: 30,
      goldReward: 1900,
      expReward: 1100,
      guaranteedDrops: [
         { itemId: 'dragon_scale', qty: 2 },
         { itemId: 'crystal', qty: 4 }
      ],
      bonusDrops: [
         { itemId: 'dragon_scale', chance: 0.6 },
         { itemId: 'potion_hi', chance: 0.6 }
      ]
   }
})

export const RPG_WORLD_BOSSES: readonly RpgWorldBossTemplate[] = Object.freeze([
   {
      id: 'ancient_wyvern',
      name: 'Ancient Wyvern',
      level: 20,
      maxHp: 3500,
      atk: 48,
      rewardPoolGold: 4500,
      rewardPoolExp: 2200
   },
   {
      id: 'obsidian_titan',
      name: 'Obsidian Titan',
      level: 28,
      maxHp: 5000,
      atk: 62,
      rewardPoolGold: 6500,
      rewardPoolExp: 3200
   },
   {
      id: 'abyssal_leviathan',
      name: 'Abyssal Leviathan',
      level: 35,
      maxHp: 6500,
      atk: 75,
      rewardPoolGold: 8500,
      rewardPoolExp: 4400
   }
])

export const RPG_DAILY_QUEST_TEMPLATES: readonly RpgQuestTemplate[] = Object.freeze([
   {
      id: 'q_hunt',
      type: 'hunt',
      title: 'Berburu 3 monster',
      target: 3,
      rewardGold: 220,
      rewardExp: 140
   },
   {
      id: 'q_adv',
      type: 'adventure',
      title: 'Selesaikan 2 petualangan',
      target: 2,
      rewardGold: 260,
      rewardExp: 160
   },
   {
      id: 'q_dungeon',
      type: 'dungeon',
      title: 'Taklukkan 1 dungeon',
      target: 1,
      rewardGold: 350,
      rewardExp: 220
   },
   {
      id: 'q_craft',
      type: 'craft',
      title: 'Craft 1 item/gear',
      target: 1,
      rewardGold: 180,
      rewardExp: 120
   }
])
