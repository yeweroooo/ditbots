import { scrapeNotoEmojiAnimation } from '../../lib/emojito.js'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['emojito'],
   use: 'emoji',
   category: 'converter',
   async: async (m, { client, args, isPrefix, command, Utils, limitter, setting }) => {
      try {
         const [emoji] = args
         if (!emoji) return client.reply(m.chat, Utils.example(isPrefix, command, '😳'), m)

         await client.sendReact(m.chat, '🕒', m.key)
         const result = await scrapeNotoEmojiAnimation(emoji)
         if (!result) {
            return client.reply(m.chat, Utils.texted('bold', '❌ Emoji animation not found.'), m)
         }

         await client.sendSticker(m.chat, result.buffer, m, {
            packname: setting.sk_pack,
            author: setting.sk_author,
            categories: [emoji]
         })
         limitter()
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
