import { RPG_ITEMS, RPG_RECIPES } from '../../lib/rpg/catalog.js'
import {
   computeEconomySnapshot,
   depositBank,
   ensureRpgUser,
   ensureRpgWorld,
   getDynamicBuyPrice,
   transferGold,
   withdrawBank
} from '../../lib/rpg/economy.js'
import {
   runBlacksmithRepair,
   runBlacksmithUpgrade,
   runCraft,
   runShopBuy,
   runShopSell
} from '../../lib/rpg/engine.js'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['shop', 'buy', 'sell', 'craft', 'repair', 'upgrade', 'bank', 'deposit', 'withdraw', 'transfer'],
   hidden: ['nabung', 'tarik', 'tf', 'blacksmith'],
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

         if (cmd === 'shop') {
            const snap = computeEconomySnapshot(dbUsers, world)
            const lines = Object.values(RPG_ITEMS)
               .filter((item) => item.buyPrice !== null)
               .map((item) => {
                  const dynPrice = getDynamicBuyPrice(item, snap) ?? item.buyPrice
                  return `• *${item.name}* (\`${item.id}\`) — Beli: *${dynPrice}g* | Jual: ${item.sellPrice}g\n  ${item.description}`
               })
            return client.reply(
               m.chat,
               `乂  *R P G  S H O P* (Indeks Harga: ${snap.priceMultiplier}x)\n\n${lines.join('\n')}\n\nBeli: *${isPrefix}buy <id> [jumlah]*`,
               m
            )
         }

         if (cmd === 'buy') {
            if (!args[0]) return client.reply(m.chat, Utils.example(isPrefix, command, 'potion_hp 2'), m)
            const qty = args[1] ? Number.parseInt(args[1], 10) : 1
            const res = runShopBuy(rpg, world, dbUsers, args[0], qty)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(m.chat, `🛒 Membeli ${res.qty}x *${res.itemName}* seharga ${res.totalCost} gold.`, m)
         }

         if (cmd === 'sell') {
            if (!args[0]) return client.reply(m.chat, Utils.example(isPrefix, command, 'wood 3'), m)
            const qty = args[1] ? Number.parseInt(args[1], 10) : 1
            const res = runShopSell(rpg, world, dbUsers, args[0], qty)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(m.chat, `💰 Menjual ${res.qty}x *${res.itemName}* dan mendapat +${res.goldReceived} gold.`, m)
         }

         if (cmd === 'craft') {
            if (!args[0]) {
               const recipes = Object.values(RPG_RECIPES)
                  .map((r) => {
                     const ing = Object.entries(r.ingredients)
                        .map(([id, q]) => `${q}x ${RPG_ITEMS[id]?.name ?? id}`)
                        .join(' + ')
                     return `• *${RPG_ITEMS[r.outputId]?.name ?? r.outputId}* (\`${r.outputId}\`) — ${ing} + ${r.goldCost}g`
                  })
                  .join('\n')
               return client.reply(m.chat, `乂  *C R A F T I N G*\n\n${recipes}\n\nContoh: *${isPrefix}craft iron_blade*`, m)
            }
            const res = runCraft(rpg, world, args[0])
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            const questLine = res.questsDone.length ? `\n📜 Quest selesai: ${res.questsDone.join(', ')}` : ''
            return client.reply(m.chat, `🔨 Berhasil membuat ${res.qty}x *${res.itemName}* (biaya ${res.goldCost} gold).${questLine}`, m)
         }

         if (cmd === 'repair' || cmd === 'blacksmith') {
            const res = runBlacksmithRepair(rpg, world, dbUsers)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(
               m.chat,
               `🛠️ Equipment selesai diperbaiki! Biaya: *${res.costGold} gold*${res.usedOre ? ' (diskon 50% memakai 1x Iron Ore)' : ''}.`,
               m
            )
         }

         if (cmd === 'upgrade') {
            const slot = (args[0] || '').toLowerCase()
            if (slot !== 'weapon' && slot !== 'armor') {
               return client.reply(m.chat, Utils.example(isPrefix, command, 'weapon'), m)
            }
            const res = runBlacksmithUpgrade(rpg, world, slot)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(
               m.chat,
               `✨ Berhasil upgrade *${res.slot}* ke *+${res.newLevel}* (biaya ${res.costGold} gold + Mana Crystal)!`,
               m
            )
         }

         if (cmd === 'bank') {
            if (!rpg.registered) return client.reply(m.chat, `Belum terdaftar. Ketik *${isPrefix}rpgstart warrior*.`, m)
            return client.reply(
               m.chat,
               `🏦 *R P G  B A N K*\n\n   ◦ *Kantong* : ${rpg.gold} gold\n   ◦ *Saldo Bank* : ${rpg.bank} / ${rpg.bankCap} gold\n\nGunakan *${isPrefix}deposit <jml|all>* atau *${isPrefix}withdraw <jml|all>*`,
               m
            )
         }

         if (cmd === 'deposit' || cmd === 'nabung') {
            if (!rpg.registered) return client.reply(m.chat, `Belum terdaftar. Ketik *${isPrefix}rpgstart warrior*.`, m)
            if (!args[0]) return client.reply(m.chat, Utils.example(isPrefix, command, '500'), m)
            const raw = args[0].toLowerCase() === 'all' ? 'all' : Number.parseInt(args[0], 10)
            const res = depositBank(rpg, raw)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(m.chat, `🏦 Berhasil menyimpan *${res.deposited} gold* ke bank. Saldo: ${rpg.bank}/${rpg.bankCap}`, m)
         }

         if (cmd === 'withdraw' || cmd === 'tarik') {
            if (!rpg.registered) return client.reply(m.chat, `Belum terdaftar. Ketik *${isPrefix}rpgstart warrior*.`, m)
            if (!args[0]) return client.reply(m.chat, Utils.example(isPrefix, command, '500'), m)
            const raw = args[0].toLowerCase() === 'all' ? 'all' : Number.parseInt(args[0], 10)
            const res = withdrawBank(rpg, raw)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(m.chat, `🏦 Berhasil menarik *${res.withdrawn} gold* dari bank. Kantong: ${rpg.gold}`, m)
         }

         if (cmd === 'transfer' || cmd === 'tf') {
            if (!rpg.registered) return client.reply(m.chat, `Belum terdaftar. Ketik *${isPrefix}rpgstart warrior*.`, m)
            const mentioned = m.mentionedJid?.[0] || m.quoted?.sender
            const numericArg = args.find((a) => /^\d+$/.test(a))
            if (!mentioned || !numericArg) {
               return client.reply(m.chat, `Contoh: *${isPrefix}transfer @user 500* (atau reply pesan target)`, m)
            }
            const targetJid = client.decodeJid(mentioned)
            const targetUser = dbUsers.find((u) => u.jid === targetJid)
            if (!targetUser) return client.reply(m.chat, '❌ Pemain tujuan belum terdaftar di database bot.', m)
            const targetRpg = ensureRpgUser(targetUser)
            const amount = Number.parseInt(numericArg, 10)
            const res = transferGold(rpg, targetRpg, world, amount)
            if (!res.ok) return client.reply(m.chat, `❌ ${res.reason}`, m)
            return client.reply(
               m.chat,
               `💸 Transfer *${res.sent} gold* ke @${targetJid.split('@')[0]} berhasil!\n◦ *Diterima* : ${res.received} gold\n◦ *Pajak 5% (Burned)* : ${res.tax} gold`,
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
