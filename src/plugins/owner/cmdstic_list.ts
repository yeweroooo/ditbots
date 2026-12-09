import { format } from 'date-fns'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['cmdstic'],
   category: 'owner',
   async: async (m, { client, Utils }) => {
      try {
         const stickers = global.db.sticker ?? {}
         const cmdKeys = Object.keys(stickers)
         if (cmdKeys.length === 0) {
            return client.reply(m.chat, Utils.texted('bold', '❌ No sticker commands.'), m)
         }

         let teks = '乂  *C M D - L I S T*\n\n'
         for (let i = 0; i < cmdKeys.length; i++) {
            const key = cmdKeys[i]
            if (!Object.hasOwn(stickers, key)) continue
            const entry = stickers[key]
            const cmdText = typeof entry?.text === 'string' ? entry.text : String(entry?.text ?? '-')
            const createdMs = typeof entry?.created === 'number' ? entry.created : Number(entry?.created ?? 0)
            const createdLabel = createdMs > 0 ? format(createdMs, 'dd/MM/yy HH:mm:ss') : '-'

            teks += `${Utils.texted('bold', `${i + 1}.`)} ${key}\n`
            teks += `\t◦  ${Utils.texted('bold', 'Text')} : ${cmdText}\n`
            teks += `\t◦  ${Utils.texted('bold', 'Created')} : ${createdLabel}\n\n`
         }

         await m.reply(teks + global.footer)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
