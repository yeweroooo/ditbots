import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['owner'],
   category: 'miscs',
   async: async (m, { client, Config }) => {
      try {
         await client.sendContact(
            m.chat,
            {
               name: Config.owner_name,
               number: Config.owner,
               about: 'Owner & Creator'
            },
            m,
            {
               org: 'ditbots',
               website: 'https://github.com/yeweroooo/ditbots'
            }
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
