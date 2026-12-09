import { upload } from '@neoxr/helper'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['smeme'],
   use: 'text | text',
   category: 'converter',
   async: async (m, { client, text, isPrefix, command, Utils, limitter, setting }) => {
      try {
         if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'Hi | Dude'), m)

         const q = m.quoted ?? m
         const mime = client.message.get(q)?.mimetype ?? ''
         if (!mime) return client.reply(m.chat, Utils.texted('bold', '❌ Reply photo.'), m)
         if (!/image\/(jpe?g|png)/i.test(mime)) {
            return client.reply(m.chat, Utils.texted('bold', '❌ Only for photo.'), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const img = await q.download()
         if (!img) return client.reply(m.chat, global.status.wrong, m)

         const uploaded = await upload(img)
         if (!uploaded?.data?.url) return client.reply(m.chat, global.status.fail, m)

         const [topRaw, bottomRaw] = text.split('|')
         const top = topRaw ? topRaw : ' '
         const bottom = bottomRaw ?? ''
         const memeUrl = new URL(
            `https://api.memegen.link/images/custom/${encodeURIComponent(top)}/${encodeURIComponent(bottom)}.png`
         )
         memeUrl.searchParams.set('background', uploaded.data.url)

         await client.sendSticker(m.chat, memeUrl.toString(), m, {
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
