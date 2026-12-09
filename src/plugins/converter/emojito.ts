import type { PluginDefinition } from '../../types/bot.js'

interface EmojitoResponse {
   url?: string
}

export const run: PluginDefinition = {
   usage: ['emojito'],
   use: 'emoji',
   category: 'converter',
   async: async (m, { client, args, isPrefix, command, Utils, limitter, setting }) => {
      try {
         const [emoji] = args
         if (!emoji) return client.reply(m.chat, Utils.example(isPrefix, command, '😳'), m)

         await client.sendReact(m.chat, '🕒', m.key)
         const json = await Api.neoxr<EmojitoResponse>('/emojito', { q: emoji })
         if (!json.status || !json.data?.url) {
            return client.reply(m.chat, Utils.texted('bold', `❌ ${json.msg || "Can't convert emoji."}`), m)
         }

         const buffer = await Utils.fetchAsBuffer(json.data.url)
         await client.sendSticker(m.chat, buffer, m, {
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
