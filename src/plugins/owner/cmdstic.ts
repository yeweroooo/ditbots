import type { PluginDefinition } from '../../types/bot.js'

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

interface StickerCommandEntry {
   text: string
   created: number
   [key: string]: unknown
}

function serializeFileHash(rawHash: unknown): string {
   if (!rawHash) return ''
   if (rawHash instanceof Uint8Array) {
      return Array.from(rawHash).join('')
   }
   if (Array.isArray(rawHash)) {
      return rawHash.map((part) => String(part)).join('')
   }
   if (typeof rawHash === 'string') {
      return rawHash.replace(/,/g, '')
   }
   return ''
}

export const run: PluginDefinition = {
   usage: ['+cmdstic', '-cmdstic'],
   use: 'text / command',
   category: 'owner',
   async: async (m, { client, text, command, Utils }) => {
      try {
         global.db.sticker = global.db.sticker || {}
         const stickers = global.db.sticker as Record<string, StickerCommandEntry>

         const q = m.quoted ? m.quoted : m
         const msg = client.message.get(q)

         if (!m.quoted || !msg?.mimetype || !/webp/i.test(msg.mimetype)) {
            const actionText =
               command === '+cmdstic'
                  ? 'used as sticker command'
                  : 'removed from the sticker command list'
            return client.reply(
               m.chat,
               Utils.texted('bold', `❌ Reply to the sticker that will be ${actionText}.`),
               m
            )
         }

         const hash = serializeFileHash(msg.fileSha256)
         if (!hash || FORBIDDEN_KEYS.has(hash)) {
            return client.reply(m.chat, Utils.texted('bold', '❌ Cannot read sticker hash.'), m)
         }

         const existing = Object.hasOwn(stickers, hash) ? stickers[hash] : undefined

         if (command === '+cmdstic') {
            const trimmed = text.trim()
            if (!trimmed) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ Please provide a text or command.'),
                  m
               )
            }

            if (existing) {
               return client.reply(
                  m.chat,
                  `${Utils.texted('bold', '❌ Sticker is already in the database with text / command')} : ${Utils.texted('monospace', String(existing.text ?? ''))}`,
                  m
               )
            }

            stickers[hash] = {
               text: trimmed,
               created: Date.now()
            }

            return client.reply(
               m.chat,
               `${Utils.texted('bold', '✅ Sticker successfully set as text / command')} : ${Utils.texted('monospace', trimmed)}`,
               m
            )
         }

         if (command === '-cmdstic') {
            if (!existing) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ Sticker is not in the database.'),
                  m
               )
            }

            delete stickers[hash]
            return client.reply(
               m.chat,
               Utils.texted('bold', '✅ Sticker command successfully removed.'),
               m
            )
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
