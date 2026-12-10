import { ensureRpgUser, ensureRpgWorld, refreshDailyCounters } from '../../lib/rpg/economy.js'
import {
   acceptDuelChallenge,
   claimDailyQuest,
   createDuelChallenge,
   declineDuelChallenge,
   runGuildAction,
   runPetAction
} from '../../lib/rpg/engine.js'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['quest', 'guild', 'pet', 'duel'],
   hidden: ['quests', 'pvp'],
   category: 'rpg',
   async: async (m, { client, args, isPrefix, command, users, Utils }) => {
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

         if (cmd === 'quest' || cmd === 'quests') {
            if (!rpg.registered) return client.reply(m.chat, `Belum terdaftar. Ketik *${isPrefix}rpgstart warrior*.`, m)
            refreshDailyCounters(rpg)

            if ((args[0] || '').toLowerCase() === 'claim') {
               const num = Number.parseInt(args[1] || '', 10)
               if (Number.isNaN(num)) return client.reply(m.chat, Utils.example(isPrefix, command, 'claim 1'), m)
               const res = claimDailyQuest(rpg, world, dbUsers, num)
               if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
               return client.reply(
                  m.chat,
                  `🎉 Quest "${res.title}" diklaim! +${res.goldGained} gold, +${res.expGained} EXP` +
                     (res.levelsGained ? ` (Level UP ke Lv.${rpg.level}!)` : ''),
                  m
               )
            }

            const lines = rpg.quests.tasks.map((t, i) => {
               const status = t.claimed ? '✅ Diklaim' : t.progress >= t.target ? '🎁 Siap klaim' : '⏳ Proses'
               return `${i + 1}. *${t.title}* (${t.progress}/${t.target}) — ${t.rewardGold}g, ${t.rewardExp} EXP [${status}]`
            })
            return client.reply(
               m.chat,
               `乂  *D A I L Y  Q U E S T S*\n\n${lines.join('\n')}\n\nKlaim dengan: *${isPrefix}quest claim <nomor>*`,
               m
            )
         }

         if (cmd === 'guild') {
            const action = args[0] || 'info'
            const rest = args.slice(1).join(' ')
            const res = runGuildAction(rpg, world, m.sender, action, rest)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(m.chat, res.message, m)
         }

         if (cmd === 'pet') {
            const action = args[0] || 'info'
            const rest = args.slice(1).join(' ')
            const res = runPetAction(rpg, world, action, rest)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(m.chat, res.message, m)
         }

         if (cmd === 'duel' || cmd === 'pvp') {
            if (!rpg.registered) return client.reply(m.chat, `Belum terdaftar. Ketik *${isPrefix}rpgstart warrior*.`, m)
            const sub = (args[0] || '').toLowerCase()

            if (sub === 'accept') {
               const res = acceptDuelChallenge(
                  m.sender,
                  (jid) => {
                     const found = dbUsers.find((u) => u.jid === jid)
                     return found ? ensureRpgUser(found) : null
                  },
                  world
               )
               if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
               return client.reply(
                  m.chat,
                  `⚔️ *D U E L  S E L E S A I* (${res.rounds} ronde)\n` +
                     `🏆 Pemenang: @${res.winnerJid.split('@')[0]}\n` +
                     (res.wagerWon > 0
                        ? `◦ *Hadiah Taruhan* : +${res.wagerWon} gold\n◦ *Pajak Arena 5% (Burned)* : ${res.taxBurned} gold`
                        : '◦ *Mode* : Sparring (tanpa taruhan)'),
                  m
               )
            }

            if (sub === 'decline') {
               const cancelled = declineDuelChallenge(m.sender)
               return client.reply(
                  m.chat,
                  cancelled ? 'Tantangan duel ditolak.' : 'Tidak ada tantangan duel aktif.',
                  m
               )
            }

            const mentioned = m.mentionedJid?.[0] || m.quoted?.sender
            if (!mentioned) {
               return client.reply(
                  m.chat,
                  `Tantang pemain: *${isPrefix}duel @user [taruhan]*\nTerima/Tolak: *${isPrefix}duel accept* / *${isPrefix}duel decline*`,
                  m
               )
            }

            const targetJid = client.decodeJid(mentioned)
            const targetUser = dbUsers.find((u) => u.jid === targetJid)
            if (!targetUser) return client.reply(m.chat, '❌ Lawan belum terdaftar di database bot.', m)
            const targetRpg = ensureRpgUser(targetUser)
            const numericArg = args.find((a) => /^\d+$/.test(a))
            const wager = numericArg ? Number.parseInt(numericArg, 10) : 0

            const challenge = createDuelChallenge(m.sender, targetJid, wager, rpg, targetRpg)
            if (!challenge.ok) return client.reply(m.chat, `❌ ${challenge.reason}`, m)
            return client.reply(
               m.chat,
               `⚔️ @${m.sender.split('@')[0]} menantang @${targetJid.split('@')[0]} berduel!\n` +
                  `◦ *Taruhan* : ${wager} gold (pajak arena 5%)\n` +
                  `Ketik *${isPrefix}duel accept* dalam 2 menit untuk bertarung!`,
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
