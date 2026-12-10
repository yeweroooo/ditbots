import { RPG_CLASSES, RPG_ITEMS } from '../../lib/rpg/catalog.js'
import {
   applyPassiveRegen,
   computeEconomySnapshot,
   computeExpNeeded,
   ensureRpgUser,
   ensureRpgWorld,
   getEffectiveStats
} from '../../lib/rpg/economy.js'
import {
   claimDaily,
   getRpgLeaderboard,
   registerHero,
   runEquip,
   runHeal,
   runUseItem,
   runWork
} from '../../lib/rpg/engine.js'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['rpg', 'rpgstart', 'rpgprofile', 'inv', 'equip', 'use', 'heal', 'daily', 'work', 'rpgtop', 'rpgeco'],
   hidden: ['hero', 'inventory', 'rpgstat'],
   category: 'rpg',
   async: async (m, { client, args, text, isPrefix, command, users, Utils }) => {
      try {
         const cmd = command.toLowerCase()
         const dbUsers = global.db?.users ?? []
         const rpg = ensureRpgUser(users)
         const world = global.db ? ensureRpgWorld(global.db) : {
            guilds: {},
            worldBoss: null,
            economy: {
               totalMinted: 0,
               totalBurned: 0,
               taxCollected: 0,
               shopSpent: 0,
               repairSpent: 0,
               guildBurned: 0,
               lastUpdated: Date.now()
            }
         }

         if (cmd === 'rpg') {
            const guide =
               `乂  *D I T B O T S  R P G*\n\n` +
               `*Mulai & Profil*\n` +
               `◦ ${isPrefix}rpgstart <warrior|mage|rogue|paladin>\n` +
               `◦ ${isPrefix}rpgprofile / ${isPrefix}inv / ${isPrefix}heal\n` +
               `◦ ${isPrefix}equip <item_id> / ${isPrefix}use <item_id>\n\n` +
               `*Aksi & Grinding*\n` +
               `◦ ${isPrefix}hunt / ${isPrefix}adventure / ${isPrefix}work / ${isPrefix}daily\n` +
               `◦ ${isPrefix}dungeon <tier> / ${isPrefix}boss [attack]\n\n` +
               `*Ekonomi & Crafting*\n` +
               `◦ ${isPrefix}shop / ${isPrefix}buy <id> [qty] / ${isPrefix}sell <id> [qty]\n` +
               `◦ ${isPrefix}craft [id] / ${isPrefix}repair / ${isPrefix}upgrade <weapon|armor>\n` +
               `◦ ${isPrefix}bank / ${isPrefix}deposit <jml|all> / ${isPrefix}withdraw <jml|all>\n` +
               `◦ ${isPrefix}transfer @user <jml> / ${isPrefix}rpgeco\n\n` +
               `*Sosial & Quest*\n` +
               `◦ ${isPrefix}quest [claim <no>] / ${isPrefix}guild / ${isPrefix}pet / ${isPrefix}duel\n` +
               `◦ ${isPrefix}rpgtop [level|wealth|boss]\n\n` +
               global.footer
            return client.reply(m.chat, guide, m)
         }

         if (cmd === 'rpgstart') {
            if (!args[0]) {
               const classList = Object.values(RPG_CLASSES)
                  .map((c) => `• *${c.name}* (\`${c.id}\`) — ${c.description}`)
                  .join('\n')
               return client.reply(
                  m.chat,
                  `Pilih class untuk memulai:\n\n${classList}\n\nContoh: *${isPrefix}rpgstart warrior*`,
                  m
               )
            }
            const res = registerHero(rpg, args[0])
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            const cls = RPG_CLASSES[res.className]
            return client.reply(
               m.chat,
               `🎉 Karakter *${cls.name}* berhasil dibuat!\n◦ *Gold* : 250\n◦ *Starter Gear* : ${RPG_ITEMS[cls.starterWeapon].name} & ${RPG_ITEMS[cls.starterArmor].name}\n◦ *Bonus* : 2x HP Potion\n\nKetik *${isPrefix}rpg* untuk daftar perintah.`,
               m
            )
         }

         if (cmd === 'rpgeco') {
            const snap = computeEconomySnapshot(dbUsers, world)
            const out =
               `乂  *R P G  E C O N O M Y*\n\n` +
               `   ◦ *Active Players* : ${snap.activePlayers}\n` +
               `   ◦ *Circulating Gold* : ${Utils.formatter(String(snap.circulatingGold))}\n` +
               `   ◦ *Avg Wealth / Target* : ${snap.avgWealth} / ${snap.targetWealth}\n` +
               `   ◦ *Inflation Index* : ${snap.inflationRatio}x\n` +
               `   ◦ *Reward Multiplier* : ${snap.faucetMultiplier}x\n` +
               `   ◦ *Shop Price Multiplier* : ${snap.priceMultiplier}x\n` +
               `   ◦ *Total Minted* : ${Utils.formatter(String(snap.totalMinted))}\n` +
               `   ◦ *Total Burned* : ${Utils.formatter(String(snap.totalBurned))}\n` +
               `   ◦ *Net Supply* : ${Utils.formatter(String(snap.netSupply))}\n\n` +
               global.footer
            return client.reply(m.chat, out, m)
         }

         if (cmd === 'rpgtop') {
            const modeArg = (args[0] || 'level').toLowerCase()
            const mode = modeArg === 'wealth' || modeArg === 'boss' ? modeArg : 'level'
            const top = getRpgLeaderboard(dbUsers, mode, 10)
            if (!top.length) return client.reply(m.chat, 'Belum ada pemain RPG terdaftar.', m)
            const lines = top.map((e, i) => {
               const metric =
                  mode === 'wealth'
                     ? `${Utils.formatter(String(e.wealth))} gold`
                     : mode === 'boss'
                        ? `${Utils.formatter(String(e.bossDamageTotal))} dmg`
                        : `Lv.${e.level}`
               return `${i + 1}. *${e.name}* (${RPG_CLASSES[e.className].name}) — ${metric}`
            })
            return client.reply(m.chat, `乂  *R P G  L E A D E R B O A R D (${mode.toUpperCase()})*\n\n${lines.join('\n')}`, m)
         }

         if (cmd === 'rpgprofile' || cmd === 'hero' || cmd === 'rpgstat') {
            if (!rpg.registered) return client.reply(m.chat, `Belum terdaftar. Ketik *${isPrefix}rpgstart warrior*.`, m)
            applyPassiveRegen(rpg)
            const stats = getEffectiveStats(rpg, world)
            const wName = rpg.equipment.weapon
               ? `${RPG_ITEMS[rpg.equipment.weapon]?.name ?? rpg.equipment.weapon} +${rpg.equipment.weaponUpgrade} (${rpg.equipment.weaponDurability} dur)`
               : '-'
            const aName = rpg.equipment.armor
               ? `${RPG_ITEMS[rpg.equipment.armor]?.name ?? rpg.equipment.armor} +${rpg.equipment.armorUpgrade} (${rpg.equipment.armorDurability} dur)`
               : '-'
            const gName = rpg.guildId && world.guilds[rpg.guildId] ? `${world.guilds[rpg.guildId].name} (Lv.${world.guilds[rpg.guildId].level})` : '-'
            const pName = rpg.pet ? `${rpg.pet.name} (Lv.${rpg.pet.level})` : '-'
            const msg =
               `乂  *H E R O  P R O F I L E*\n\n` +
               `   ◦ *Class* : ${RPG_CLASSES[rpg.className].name}\n` +
               `   ◦ *Level* : ${rpg.level} (${rpg.exp}/${computeExpNeeded(rpg.level)} EXP)\n` +
               `   ◦ *HP* : ${rpg.hp}/${rpg.maxHp}\n` +
               `   ◦ *Stamina* : ${rpg.stamina}/${rpg.maxStamina}\n` +
               `   ◦ *ATK / DEF / CRIT* : ${stats.atk} / ${stats.def} / ${Math.round(stats.critChance * 100)}%\n` +
               `   ◦ *Gold / Bank* : ${rpg.gold} / ${rpg.bank} (Cap ${rpg.bankCap})\n` +
               `   ◦ *Weapon* : ${wName}${stats.weaponBroken ? ' [RUSAK]' : ''}\n` +
               `   ◦ *Armor* : ${aName}${stats.armorBroken ? ' [RUSAK]' : ''}\n` +
               `   ◦ *Pet* : ${pName}\n` +
               `   ◦ *Guild* : ${gName}\n` +
               `   ◦ *Record* : ${rpg.wins}W / ${rpg.losses}L (${rpg.dungeonsCleared} dungeon)\n\n` +
               global.footer
            return client.reply(m.chat, msg, m)
         }

         if (cmd === 'inv' || cmd === 'inventory') {
            if (!rpg.registered) return client.reply(m.chat, `Belum terdaftar. Ketik *${isPrefix}rpgstart warrior*.`, m)
            const entries = Object.entries(rpg.inventory).filter(([, qty]) => qty > 0)
            if (!entries.length) {
               return client.reply(m.chat, `Inventory kosong. Gold: *${rpg.gold}* | Bank: *${rpg.bank}*`, m)
            }
            const lines = entries.map(([id, qty]) => `• *${RPG_ITEMS[id]?.name ?? id}* (\`${id}\`) × ${qty}`)
            return client.reply(
               m.chat,
               `乂  *I N V E N T O R Y*\n\nGold: *${rpg.gold}* | Bank: *${rpg.bank}*\n\n${lines.join('\n')}`,
               m
            )
         }

         if (cmd === 'equip') {
            if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'iron_blade'), m)
            const res = runEquip(rpg, text)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(m.chat, `✅ Berhasil memakai *${res.itemName}* pada slot *${res.slot}*.`, m)
         }

         if (cmd === 'use') {
            if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'potion_hp'), m)
            const res = runUseItem(rpg, text)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(m.chat, `✅ ${res.message}`, m)
         }

         if (cmd === 'heal') {
            const res = runHeal(rpg, world, dbUsers)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            const via = res.method === 'potion' ? 'menggunakan HP Potion' : `beristirahat di inn (${res.costGold} gold)`
            return client.reply(m.chat, `💚 Pulih melalui ${via}. HP: *${res.hp}/${res.maxHp}*`, m)
         }

         if (cmd === 'daily') {
            const res = claimDaily(rpg, world, dbUsers)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(
               m.chat,
               `🎁 *Daily Reward*\n◦ +${res.goldGained} gold\n◦ +${res.expGained} EXP\n◦ +1x HP Potion` +
                  (res.levelsGained ? `\n🎉 Level UP! Sekarang Lv.${rpg.level}` : ''),
               m
            )
         }

         if (cmd === 'work') {
            const res = runWork(rpg, world, dbUsers)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(
               m.chat,
               `⚒️ *${res.job}*\n◦ +${res.goldGained} gold\n◦ +${res.expGained} EXP` +
                  (res.levelsGained ? `\n🎉 Level UP! Sekarang Lv.${rpg.level}` : ''),
               m
            )
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
