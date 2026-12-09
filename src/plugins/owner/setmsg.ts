import type { PluginDefinition } from '../../types/bot.js'

function explain(prefix: string, command: string): string {
   return `Sorry, can't return without text, and this explanation and how to use :

*1.* +tag : for mention sender.
*2.* +name : to getting sender name.
*3.* +version : to show ZapoJS version.

• *Example* : ${prefix + command} Hi +tag +greeting, i'm an automation system`
}

export const run: PluginDefinition = {
   usage: ['setmsg'],
   use: 'text',
   category: 'owner',
   async: async (m, { client, text, isPrefix, command, setting, Utils }) => {
      try {
         if (!text) return client.reply(m.chat, explain(isPrefix, command), m)

         setting.msg = text
         await client.reply(m.chat, Utils.texted('bold', '✅ Menu message successfully set.'), m)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
