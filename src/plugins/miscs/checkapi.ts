import type { PluginDefinition } from '../../types/bot.js'

interface CheckApiData {
   name?: string
   limit?: number
   total?: number
   premium?: boolean
   expired_at?: string
   url?: string
}

export const run: PluginDefinition = {
   usage: ['checkapi'],
   category: 'miscs',
   async: async (m, { client, Utils }) => {
      try {
         const json = await Api.neoxr<CheckApiData>('/check')
         if (!json.status || !json.data) {
            return m.reply(Utils.jsonFormat(json))
         }

         let caption = '乂 A P I K E Y\n\n'
         caption += `   ◦  *Name* : ${json.data.name ?? '-'}\n`
         caption += `   ◦  *Limit* : (${json.data.limit ?? 0} / ${json.data.total ?? 0})\n`
         caption += `   ◦  *Premium* : ${json.data.premium ? '√' : '×'}\n`
         caption += `   ◦  *Expired* : ${json.data.expired_at ?? '-'}\n\n`
         caption += global.footer

         if (json.data.url) {
            await client.sendFile(m.chat, json.data.url, '', caption, m)
         } else {
            await client.reply(m.chat, caption, m)
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
