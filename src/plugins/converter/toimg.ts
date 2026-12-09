import sharp from 'sharp'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['toimg'],
   use: 'reply sticker',
   category: 'converter',
   async: async (m, { client, Utils, limitter }) => {
      try {
         if (!m.quoted || !/sticker/i.test(m.quoted.mtype)) {
            return client.reply(
               m.chat,
               Utils.texted(
                  'bold',
                  '❌ Reply to sticker or video you want to convert to an image/photo (not supported for sticker animation).'
               ),
               m
            )
         }
         if (/lottie/i.test(m.quoted.mtype)) {
            return client.reply(m.chat, Utils.texted('bold', '❌ Lottie Sticker is not supported.'), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const media = await m.quoted.download()
         if (!media) return client.reply(m.chat, global.status.wrong, m)

         const buffer = await sharp(media).png().toBuffer()
         await client.sendFile(m.chat, buffer, '', '', m)
         limitter()
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
