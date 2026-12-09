import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['restart'],
   category: 'owner',
   async: async (m, { client, Utils }) => {
      try {
         await client.reply(m.chat, Utils.texted('bold', 'Restarting . . .'), m)
         process.send?.('reset')
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
