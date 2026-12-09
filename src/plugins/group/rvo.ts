import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['rvo'],
   use: 'reply viewonce',
   category: 'group',
   async: async (m, { client, Utils }) => {
      try {
         if (!m.quoted) {
            return await client.reply(
               m.chat,
               Utils.texted('bold', '❌ Reply viewonce message to use this command.'),
               m
            )
         }

         const mediaInfo = client.message.get(m.quoted)
         const mime = mediaInfo?.mimetype || ''

         if (!/image|video|audio/.test(mime)) {
            return await client.reply(m.chat, Utils.texted('bold', '❌ Media not found.'), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)

         const buffer = await m.quoted.download()
         if (!buffer) {
            return await client.reply(m.chat, Utils.texted('bold', '❌ Media not found.'), m)
         }

         if (/(image|video)/.test(mime)) {
            return await client.sendFile(m.chat, buffer, '', mediaInfo?.caption || '', m)
         }

         if (/audio/.test(mime)) {
            return await client.sendFile(m.chat, buffer, 'audio.mp3', '', m, { ptt: true })
         }
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
