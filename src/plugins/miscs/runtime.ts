import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['runtime'],
   hidden: ['run'],
   category: 'miscs',
   async: async (m, { client, Utils }) => {
      try {
         const uptimeMs = process.uptime() * 1000
         const uptime = Utils.toTime(uptimeMs)
         await client.reply(
            m.chat,
            Utils.texted('bold', `Running for : [ ${uptime} ] (${Utils.toDate(uptimeMs)})`),
            m
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
