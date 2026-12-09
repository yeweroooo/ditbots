import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['reset'],
   category: 'owner',
   async: async (m, { client, args, setting, Config, Utils }) => {
      try {
         const [limitArg] = args
         const parsed = limitArg !== undefined ? Number(limitArg) : Number.NaN
         if (limitArg !== undefined && (!Number.isFinite(parsed) || parsed < 0)) {
            return client.reply(
               m.chat,
               Utils.texted('bold', '❌ Limit must be a valid non-negative number.'),
               m
            )
         }

         const targetLimit = limitArg !== undefined ? Math.floor(parsed) : Config.limit

         for (const user of global.db.users) {
            if (user.limit < Config.limit && !user.premium) {
               user.limit = targetLimit
            }
         }

         setting.lastReset = Date.now()
         await client.reply(
            m.chat,
            Utils.texted('bold', '✅ Successfully reset limit for user free to default.'),
            m
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
