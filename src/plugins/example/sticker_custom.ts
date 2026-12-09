import type { PluginDefinition, SettingRecord } from '../../types/bot.js'

function buildCustomStickerOptions(command: string, exif: SettingRecord): Record<string, unknown> {
   const flag =
      command === 'stclock'
         ? { lock: true }
         : command === 'stcprem'
            ? { premium: true }
            : command === 'stcai'
               ? { meta: true }
               : {}

   return {
      packname: exif.sk_pack,
      author: exif.sk_author,
      ...flag
   }
}

export const run: PluginDefinition = {
   usage: ['stclock', 'stcprem', 'stcai'],
   category: 'example',
   async: async (m, { client, command, setting: exif, Utils }) => {
      try {
         const q = m.quoted ?? m
         const mime = client.message.get(q)?.mimetype ?? ''

         if (/image\/(jpe?g|png|webp)/i.test(mime)) {
            const buffer = await q.download()
            if (!buffer) return client.reply(m.chat, global.status.wrong, m)

            await client.sendReact(m.chat, '🕒', m.key)
            await client.sendSticker(m.chat, buffer, m, buildCustomStickerOptions(command, exif))
            return
         }

         if (/video/i.test(mime)) {
            const seconds = q.msg?.seconds ?? (q as { seconds?: number }).seconds ?? 0
            if (seconds > 10) {
               return client.reply(m.chat, Utils.texted('bold', '❌ Maximum video duration is 10 seconds.'), m)
            }

            const buffer = await q.download()
            if (!buffer) return client.reply(m.chat, global.status.wrong, m)

            await client.sendReact(m.chat, '🕒', m.key)
            await client.sendSticker(m.chat, buffer, m, buildCustomStickerOptions(command, exif))
            return
         }

         await client.reply(m.chat, Utils.texted('bold', '❌ Reply to a photo, sticker, or video (max 10 seconds).'), m)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
