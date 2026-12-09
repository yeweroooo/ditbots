import type { PluginDefinition } from '../../types/bot.js'

interface EmojiMixResponse {
   url?: string
}

export const run: PluginDefinition = {
   usage: ['emojimix'],
   hidden: ['mix', 'emomix'],
   use: 'emoji + emoji',
   category: 'converter',
   async: async (m, { client, text, isPrefix, command, Utils, limitter, setting }) => {
      try {
         if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, '😳+😩'), m)

         const [rawEmo1, rawEmo2] = text.split('+')
         const emo1 = rawEmo1?.trim()
         const emo2 = rawEmo2?.trim()
         if (!emo1 || !emo2) {
            return client.reply(m.chat, Utils.texted('bold', '❌ Give 2 emoji to mix.'), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const json = await Api.neoxr<EmojiMixResponse>('/emoji', { q: `${emo1}_${emo2}` })
         if (!json.status || !json.data?.url) {
            return client.reply(m.chat, Utils.texted('bold', "❌ Emoji can't be mixed."), m)
         }

         await client.sendSticker(m.chat, json.data.url, m, {
            packname: setting.sk_pack,
            author: setting.sk_author,
            categories: [emo1, emo2]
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
