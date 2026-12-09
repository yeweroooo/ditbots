import path from 'node:path'
import { escapeRegex } from '../../lib/security.js'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['plugen', 'plugdis'],
   use: 'plugin name',
   category: 'owner',
   async: async (m, { client, args, isPrefix, command, ctx, setting, Utils }) => {
      try {
         const [pluginName] = args || []
         if (!pluginName) return client.reply(m.chat, Utils.example(isPrefix, command, 'tiktok'), m)

         setting.pluginDisable = setting.pluginDisable || []
         const pluginNames = Object.keys(ctx.plugins || {}).map((dir) =>
            path.basename(dir, path.extname(dir))
         )
         const regex = new RegExp(escapeRegex(pluginName), 'i')

         if (command === 'plugdis') {
            const matched = pluginNames.filter((name) => regex.test(name))
            if (!matched.length) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', `❌ Plugin ${pluginName} not found.`),
                  m
               )
            }

            let disabledCount = 0
            for (const name of matched) {
               if (!setting.pluginDisable.includes(name)) {
                  setting.pluginDisable.push(name)
                  disabledCount++
               }
            }

            if (disabledCount === 0) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ All matched plugins are already disabled.'),
                  m
               )
            }

            return client.reply(
               m.chat,
               Utils.texted('bold', `✅ ${disabledCount} plugin(s) successfully disabled.`),
               m
            )
         }

         if (command === 'plugen') {
            const before = setting.pluginDisable.length
            setting.pluginDisable = setting.pluginDisable.filter((name) => !regex.test(name))
            const enabledCount = before - setting.pluginDisable.length

            if (enabledCount === 0) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ No matching plugin found in disabled list.'),
                  m
               )
            }

            return client.reply(
               m.chat,
               Utils.texted('bold', `✅ ${enabledCount} plugin(s) successfully enabled.`),
               m
            )
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
