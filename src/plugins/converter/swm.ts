import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['swm'],
   use: 'packname | author',
   category: 'converter',
   async: async (m, { client, text, isPrefix, command, Utils, limitter }) => {
      try {
         const [packname = '', ...authorParts] = text.split('|')
         const author = authorParts.join('|')
         const q = m.quoted ?? m
         const mime = client.message.get(q)?.mimetype ?? ''

         if (/image\/(jpe?g|png)/i.test(mime)) {
            const img = await q.download()
            if (!img) return client.reply(m.chat, global.status.wrong, m)

            await client.sendSticker(m.chat, img, m, {
               packname,
               author,
               meta: true
            })
            limitter()
            return
         }

         if (/video/i.test(mime)) {
            const seconds = q.msg?.seconds ?? (q as { seconds?: number }).seconds ?? 0
            if (seconds > 10) {
               return client.reply(m.chat, Utils.texted('bold', '❌ Maximum video duration is 10 seconds.'), m)
            }

            const img = await q.download()
            if (!img) return client.reply(m.chat, global.status.wrong, m)

            await client.sendSticker(m.chat, img, m, {
               packname,
               author,
               meta: true
            })
            limitter()
            return
         }

         await client.reply(
            m.chat,
            `❌ To create a watermark on sticker reply media photo or video and use this format *${isPrefix + command} packname | author*`,
            m
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
