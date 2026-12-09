import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['setmenu'],
   use: '(option)',
   category: 'owner',
   async: async (m, { client, args, isPrefix, command, setting, Utils }) => {
      try {
         const [opt] = args || []
         if (!opt) return client.reply(m.chat, Utils.example(isPrefix, command, '3'), m)
         if (!['1', '2', '3'].includes(opt)) {
            return client.reply(
               m.chat,
               Utils.texted('bold', '❌ Style not available. Available styles: 1, 2, 3.'),
               m
            )
         }

         setting.style = Number.parseInt(opt, 10)
         await client.reply(
            m.chat,
            Utils.texted('bold', `✅ Bot menu successfully set using style ${opt}.`),
            m
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
