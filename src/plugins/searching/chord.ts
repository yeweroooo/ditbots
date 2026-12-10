import { truncateOutput } from '../../lib/security.js'
import { fetchSiputzxChord, type SiputzxChordResult } from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface ChordPluginDeps {
   fetchChord: (query: string) => Promise<SiputzxChordResult | null>
}

export function createChordPlugin(deps: Partial<ChordPluginDeps> = {}): PluginDefinition {
   const fetchChord = deps.fetchChord ?? ((query: string) => fetchSiputzxChord(query))

   return {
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
            const data = await fetchChord(text.trim())
            if (!data) {
               return client.reply(m.chat, global.status.fail, m)
            }

            const header = `*${data.title}*${data.artist && data.artist !== '-' ? ` — ${data.artist}` : ''}`
            const caption = truncateOutput(`${header}\n\n${data.chord}\n\n${global.footer}`)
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
}

export const run: PluginDefinition = createChordPlugin()
