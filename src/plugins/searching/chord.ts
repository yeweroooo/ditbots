import { truncateOutput } from '../../lib/security.js'
import type { PluginDefinition } from '../../types/bot.js'

interface ChordResponse {
   chord?: string
}

export const run: PluginDefinition = {
   usage: ['chord'],
   use: 'query',
   category: 'searching',
   async: async (m, { client, text, isPrefix, command, Utils, limitter }) => {
      try {
         if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'lathi'), m)
         if (Utils.isUrl(text.trim())) {
            return client.reply(m.chat, '❌ This command only accepts query keywords, not a URL.', m)
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const json = await Api.neoxr<ChordResponse>('/chord', { q: text.trim() })
         if (!json.status || !json.data?.chord) {
            return client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
         }

         const caption = truncateOutput(`${json.data.chord}\n\n${global.footer}`)
         await client.reply(m.chat, caption, m)
         limitter()
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true,
   restrict: true
}
