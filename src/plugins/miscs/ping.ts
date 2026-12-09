import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['ping'],
   category: 'miscs',
   async: async (m, { client }) => {
      try {
         const start = Date.now()
         const origin = await client.reply(m.chat, 'Checking ...', m)
         const end = Date.now()
         const originId =
            origin && typeof origin === 'object' && 'id' in origin && typeof origin.id === 'string'
               ? origin.id
               : undefined

         if (originId) {
            await client.message.send(m.chat, `✨ Speed : [ ${end - start}ms ]`, {
               editKey: {
                  id: originId,
                  participant: undefined
               }
            })
         } else {
            await client.reply(m.chat, `✨ Speed : [ ${end - start}ms ]`, m)
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
