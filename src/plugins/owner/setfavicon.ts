import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['setfavicon'],
   use: 'reply foto',
   category: 'owner',
   async: async (m, { client, setting, Utils }) => {
      try {
         const q = m.quoted ? m.quoted : m
         const mime = client.message.get(q)?.mimetype || ''

         if (!/image/.test(mime)) {
            return client.reply(m.chat, Utils.texted('bold', '❌ Image not found.'), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const buffer = await q.download()
         if (!buffer) throw new Error(global.status.wrong)

         setting.icon = buffer.toString('base64')
         await client.reply(m.chat, Utils.texted('bold', '✅ Icon successfully set.'), m)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
