import { RPG_DUNGEONS } from '../../lib/rpg/catalog.js'
import { ensureRpgUser, ensureRpgWorld } from '../../lib/rpg/economy.js'
import {
   formatRemainingSeconds,
   getOrSpawnWorldBoss,
   runAdventure,
   runDungeon,
   runHunt,
   runWorldBossAttack
} from '../../lib/rpg/engine.js'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['hunt', 'adventure', 'dungeon', 'boss'],
   hidden: ['berburu', 'adv', 'raid'],
   category: 'rpg',
   async: async (m, { client, args, isPrefix, command, users }) => {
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

         if (cmd === 'hunt' || cmd === 'berburu') {
            const res = runHunt(rpg, world, dbUsers)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            if (!res.won) {
               return client.reply(
                  m.chat,
                  `💀 Kalah melawan *${res.monsterName}*!\nKamu kehilangan ${res.goldLost ?? 0} gold dari kantong.`,
                  m
               )
            }
            const dropLine = res.drops?.length ? `\n◦ *Drop* : ${res.drops.join(', ')}` : ''
            const questLine = res.questsDone?.length ? `\n📜 Quest selesai: ${res.questsDone.join(', ')}` : ''
            const lvlLine = res.levelsGained ? `\n🎉 Level UP! Sekarang Lv.${rpg.level}` : ''
            return client.reply(
               m.chat,
               `⚔️ Menang melawan *${res.monsterName}*!\n◦ *Damage Diterima* : ${res.damageTaken}\n◦ *Hadiah* : +${res.goldGained} gold, +${res.expGained} EXP${dropLine}${lvlLine}${questLine}`,
               m
            )
         }

         if (cmd === 'adventure' || cmd === 'adv') {
            const res = runAdventure(rpg, world, dbUsers)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            if (res.goldLost !== undefined) {
               return client.reply(m.chat, `💀 *${res.eventTitle}*\n${res.narrative}\nKehilangan ${res.goldLost} gold.`, m)
            }
            const dropLine = res.drops?.length ? `\n◦ *Item* : ${res.drops.join(', ')}` : ''
            const questLine = res.questsDone?.length ? `\n📜 Quest selesai: ${res.questsDone.join(', ')}` : ''
            const lvlLine = res.levelsGained ? `\n🎉 Level UP! Sekarang Lv.${rpg.level}` : ''
            return client.reply(
               m.chat,
               `🗺️ *${res.eventTitle}*\n${res.narrative}\n◦ *Hadiah* : +${res.goldGained} gold, +${res.expGained} EXP${dropLine}${lvlLine}${questLine}`,
               m
            )
         }

         if (cmd === 'dungeon') {
            if (!args[0]) {
               const tiers = Object.values(RPG_DUNGEONS)
                  .map(
                     (d) =>
                        `• *${d.name}* (\`${d.id}\`) — Min Lv.${d.minLevel}, Stamina ${d.staminaCost}${d.keyRequired ? ', Butuh Dungeon Key' : ''}`
                  )
                  .join('\n')
               return client.reply(
                  m.chat,
                  `乂  *D U N G E O N  T I E R S*\n\n${tiers}\n\nContoh: *${isPrefix}dungeon goblin_cave*`,
                  m
               )
            }
            const res = runDungeon(rpg, world, dbUsers, args[0])
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            if (!res.won) {
               return client.reply(
                  m.chat,
                  `💀 Tumbang di *${res.dungeonName}* (Boss: ${res.bossName}). Kehilangan ${res.goldLost ?? 0} gold.`,
                  m
               )
            }
            const dropLine = res.drops?.length ? `\n◦ *Loot* : ${res.drops.join(', ')}` : ''
            const questLine = res.questsDone?.length ? `\n📜 Quest selesai: ${res.questsDone.join(', ')}` : ''
            const lvlLine = res.levelsGained ? `\n🎉 Level UP! Sekarang Lv.${rpg.level}` : ''
            return client.reply(
               m.chat,
               `🏰 *${res.dungeonName}* Clear!\nBoss *${res.bossName}* berhasil ditaklukkan!\n◦ *Hadiah* : +${res.goldGained} gold, +${res.expGained} EXP${dropLine}${lvlLine}${questLine}`,
               m
            )
         }

         if (cmd === 'boss' || cmd === 'raid') {
            const sub = (args[0] || '').toLowerCase()
            if (cmd === 'boss' && sub !== 'attack' && sub !== 'hit') {
               const { boss, respawnWaitMs } = getOrSpawnWorldBoss(world)
               if (respawnWaitMs > 0) {
                  return client.reply(
                     m.chat,
                     `🐉 World Boss *${boss.name}* telah tumbang.\nRespawn dalam: *${formatRemainingSeconds(respawnWaitMs)}*`,
                     m
                  )
               }
               const topContribs = Object.entries(boss.contributors)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 5)
                  .map(([jid, dmg], idx) => `${idx + 1}. @${jid.split('@')[0]} — ${dmg} dmg`)
               return client.reply(
                  m.chat,
                  `🐉 *W O R L D  B O S S*\n\n` +
                     `   ◦ *Boss* : ${boss.name} (Lv.${boss.level})\n` +
                     `   ◦ *HP* : ${boss.hp} / ${boss.maxHp}\n` +
                     `   ◦ *Reward Pool* : ${boss.rewardPoolGold} gold, ${boss.rewardPoolExp} EXP\n` +
                     (topContribs.length ? `\n*Top Damage:*\n${topContribs.join('\n')}\n` : '') +
                     `\nSerang dengan *${isPrefix}boss attack* atau *${isPrefix}raid*`,
                  m
               )
            }

            const res = runWorldBossAttack(rpg, world, dbUsers, m.sender)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            if (res.defeated) {
               return client.reply(
                  m.chat,
                  `🏆 World Boss *${res.bossName}* DIKALAHKAN!\n◦ *Damage Kamu* : ${res.damageDealt}\n◦ *Bagian Hadiah* : +${res.rewardGold} gold, +${res.rewardExp} EXP${res.bonusScaleDropped ? '\n◦ *Bonus Last-Hit* : +1x Dragon Scale' : ''}`,
                  m
               )
            }
            if (res.goldLost !== undefined) {
               return client.reply(
                  m.chat,
                  `💥 Kamu menyerang *${res.bossName}* (${res.damageDealt} dmg), namun tumbang oleh serangan balasan (${res.damageTaken} dmg) dan kehilangan ${res.goldLost} gold.\nSisa HP Boss: ${res.bossRemainingHp}/${res.bossMaxHp}`,
                  m
               )
            }
            return client.reply(
               m.chat,
               `⚔️ Serangan ke *${res.bossName}* masuk *${res.damageDealt} dmg*!\n◦ *HP Boss* : ${res.bossRemainingHp}/${res.bossMaxHp}\n◦ *Counter Boss* : -${res.damageTaken} HP`,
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
