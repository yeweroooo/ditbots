import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['setlink'],
   use: 'url',
   category: 'owner',
   async: async (m, { client, text, isPrefix, command, Utils, setting }) => {
      try {
         const trimmed = text.trim()
         if (!trimmed) return client.reply(m.chat, Utils.example(isPrefix, command, setting.link), m)

         if (!Utils.isUrl(trimmed) || !/^https?:\/\//i.test(trimmed)) {
            return client.reply(m.chat, Utils.texted('bold', '❌ URL is invalid.'), m)
         }

         setting.link = trimmed
         await client.reply(m.chat, Utils.texted('bold', '✅ Link successfully set.'), m)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
