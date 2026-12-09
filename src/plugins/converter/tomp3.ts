import { Converter } from '@neoxr/zapo'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['tomp3', 'tovn'],
   hidden: ['toaudio'],
   use: 'reply media',
   category: 'converter',
   async: async (m, { client, command, Utils, limitter }) => {
      try {
         const q = m.quoted ?? m
         const mime = client.message.get(q)?.mimetype ?? ''
         if (!/audio|video/i.test(mime)) {
            return client.reply(m.chat, Utils.texted('bold', '❌ This feature only for audio / video.'), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const media = await q.download()
         if (!media) return client.reply(m.chat, global.status.wrong, m)

         if (/tomp3|toaudio/i.test(command)) {
            const buff = await Converter.toAudio(media)
            await client.sendFile(m.chat, buff, 'audio.mp3', '', m)
            limitter()
            return
         }

         if (/tovn/i.test(command)) {
            const buff = await Converter.toPTT(media)
            await client.sendFile(m.chat, buff, '', '', m, { ptt: true })
            limitter()
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
