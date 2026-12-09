import translate from 'translate-google-api'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['translate'],
   hidden: ['tr'],
   use: 'iso text',
   category: 'utilities',
   async: async (m, { client, text, isPrefix, command, limitter, Utils }) => {
      try {
         if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'id i love you'), m)

         const trimmed = text.trim()
         const lang = trimmed.slice(0, 2)
         const sourceText = m.quoted?.text ? m.quoted.text : trimmed.substring(2).trim()
         if (!sourceText) return client.reply(m.chat, Utils.example(isPrefix, command, 'id i love you'), m)

         try {
            const result = await translate(sourceText, { to: lang })
            await client.reply(m.chat, result[0] ?? '-', m)
            limitter()
         } catch {
            return client.reply(m.chat, Utils.texted('bold', '❌ Language code not supported.'), m)
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
