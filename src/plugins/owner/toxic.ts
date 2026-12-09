import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['+toxic', '-toxic'],
   use: 'word',
   category: 'owner',
   async: async (m, { client, args, isPrefix, command, Utils, setting }) => {
      try {
         const [word] = args
         setting.toxic = setting.toxic || []

         if (command === '+toxic') {
            if (!word) return client.reply(m.chat, Utils.example(isPrefix, command, 'fuck'), m)
            if (setting.toxic.includes(word)) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', `❌ '${word}' already in the database.`),
                  m
               )
            }

            setting.toxic.push(word)
            setting.toxic.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
            return client.reply(m.chat, Utils.texted('bold', `✅ '${word}' added successfully!`), m)
         }

         if (command === '-toxic') {
            if (!word) return client.reply(m.chat, Utils.example(isPrefix, command, 'fuck'), m)
            if (setting.toxic.length < 2) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', "❌ Sorry, you can't remove more."),
                  m
               )
            }
            if (!setting.toxic.includes(word)) {
               return client.reply(m.chat, Utils.texted('bold', `❌ '${word}' not in database.`), m)
            }

            setting.toxic = setting.toxic.filter((data) => data !== word)
            return client.reply(m.chat, Utils.texted('bold', `✅ '${word}' has been removed.`), m)
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   owner: true
}
