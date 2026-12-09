import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['info'],
   category: 'miscs',
   async: async (m, { client, Config }) => {
      try {
         const text =
            '*ditbots* Information:\n\n' +
            'Automated WhatsApp bot built with TypeScript (ESM) and ZapoJS.\n\n' +
            `◦ *Owner* : ${Config.owner_name} (${Config.owner})\n` +
            '◦ *Repository* : https://github.com/yeweroooo/ditbots\n\n' +
            'Some features may still be under active testing and refinement while compatibility and functionality are improved.'

         await m.reply(text)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
