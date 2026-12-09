import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['setwm'],
   use: 'packname | author',
   category: 'owner',
   async: async (m, { client, text, isPrefix, command, setting, Utils }) => {
      try {
         if (!text) {
            return client.reply(
               m.chat,
               Utils.example(isPrefix, command, 'Sticker by | © ditbots'),
               m
            )
         }

         const [packname = '', ...authorParts] = text.split('|')
         const author = authorParts.join('|')

         setting.sk_pack = packname.trim()
         setting.sk_author = author.trim()

         await client.reply(
            m.chat,
            Utils.texted('bold', '✅ Sticker Watermark successfully set.'),
            m
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
