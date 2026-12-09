import { truncateOutput } from '../../lib/security.js'
import type { PluginDefinition } from '../../types/bot.js'

interface BardResponse {
   message?: string
}

export const run: PluginDefinition = {
   usage: ['bard'],
   use: 'prompt',
   category: 'ai',
   async: async (m, { client, text, isPrefix, command, Utils, limitter }) => {
      try {
         if (!text) {
            return client.reply(m.chat, Utils.example(isPrefix, command, 'what is artificial intelligence'), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const json = await Api.neoxr<BardResponse>('/bard', { q: text.trim() })
         if (!json.status || !json.data?.message) {
            return client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
         }

         await client.reply(m.chat, truncateOutput(json.data.message), m)
         limitter()
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
