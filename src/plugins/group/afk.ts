import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['afk'],
   use: 'reason (optional)',
   category: 'group',
   async: async (m, { client, text, users, Utils }) => {
      try {
         if (!users) {
            return await client.reply(m.chat, global.status.fail, m)
         }

         await client.reply(
            m.chat,
            Utils.texted('bold', `✅  @${m.sender.replace(/@.+/, '')} is now AFK!`),
            m
         )
         users.afk = Date.now()
         users.afkReason = text || ''
         users.afkObj = m
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   group: true
}
