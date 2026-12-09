import type { PluginDefinition } from '../../types/bot.js'

interface BratResponse {
   url?: string
}

export const run: PluginDefinition = {
   usage: ['brat'],
   use: 'text',
   category: 'converter',
   async: async (m, { client, text, isPrefix, command, Utils, limitter, setting }) => {
      try {
         if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'neoxr bot'), m)
         if (text.length > 30) {
            return client.reply(m.chat, Utils.texted('bold', '❌ Max 30 character.'), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const json = await Api.neoxr<BratResponse>('/brat', { text })
         if (!json.status || !json.data?.url) {
            return client.reply(m.chat, Utils.texted('bold', "❌ Can't generate brat sticker."), m)
         }

         await client.sendSticker(m.chat, json.data.url, m, {
            packname: setting.sk_pack,
            author: setting.sk_author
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
