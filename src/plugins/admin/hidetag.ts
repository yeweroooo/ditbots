import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['hidetag'],
   use: 'text',
   category: 'admin tools',
   async: async (m, { client, text, participants }) => {
      try {
         const mentions = (participants ?? []).map((u) => u.id).filter(Boolean)
         return await client.reply(m.chat, text || '', null, { mentions })
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   admin: true,
   group: true
}
