import type { PluginDefinition } from '../../types/bot.js'

function flattenCommands(plugins: Record<string, { run: PluginDefinition | PluginDefinition[] }>): string[] {
   const allCommands: string[] = []

   for (const plugin of Object.values(plugins)) {
      if (!plugin?.run) continue
      const defs = Array.isArray(plugin.run) ? plugin.run : [plugin.run]
      for (const def of defs) {
         if (def.usage) {
            allCommands.push(...(Array.isArray(def.usage) ? def.usage : [def.usage]))
         }
         if (def.hidden) {
            allCommands.push(...(Array.isArray(def.hidden) ? def.hidden : [def.hidden]))
         }
      }
   }

   return allCommands
}

export const run: PluginDefinition = {
   usage: ['disable', 'enable'],
   use: 'command',
   category: 'owner',
   async: async (m, { client, args, isPrefix, command, plugins, setting, Utils }) => {
      try {
         const [target] = args || []
         if (!target) return client.reply(m.chat, Utils.example(isPrefix, command, 'tiktok'), m)

         const targetCmd = target.toLowerCase()
         const allCommands = flattenCommands(plugins)

         if (!allCommands.includes(targetCmd)) {
            return client.reply(
               m.chat,
               Utils.texted('bold', `❌ Command ${isPrefix + targetCmd} does not exist.`),
               m
            )
         }

         setting.error = setting.error || []

         if (command === 'disable') {
            if (setting.error.includes(targetCmd)) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', `❌ Command ${isPrefix + targetCmd} was previously disabled.`),
                  m
               )
            }
            setting.error.push(targetCmd)
            return client.reply(
               m.chat,
               Utils.texted('bold', `✅ Command ${isPrefix + targetCmd} disabled successfully.`),
               m
            )
         }

         if (command === 'enable') {
            if (!setting.error.includes(targetCmd)) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', `❌ Command ${isPrefix + targetCmd} was not disabled.`),
                  m
               )
            }
            setting.error = setting.error.filter((v) => v !== targetCmd)
            return client.reply(
               m.chat,
               Utils.texted('bold', `✅ Command ${isPrefix + targetCmd} successfully activated.`),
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
