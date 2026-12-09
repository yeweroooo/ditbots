import type { PluginDefinition } from '../../types/bot.js'

const MODERATION_KEYS = [
   'actinfo',
   'antidelete',
   'antilink',
   'antivirtex',
   'antitagsw',
   'autosticker',
   'left',
   'norejoin',
   'filter',
   'welcome'
] as const

type ModerationKey = (typeof MODERATION_KEYS)[number]

const MODERATION_KEY_SET: ReadonlySet<string> = new Set(MODERATION_KEYS)
const BOT_ADMIN_REQUIRED = /^(?:antilink|antivirtex|filter|antitagsw|norejoin)$/

function isModerationKey(value: string): value is ModerationKey {
   return MODERATION_KEY_SET.has(value)
}

export const run: PluginDefinition = {
   usage: [...MODERATION_KEYS],
   use: 'on / off',
   category: 'admin tools',
   async: async (m, { client, args, command, isBotAdmin, groupSet, Utils }) => {
      try {
         if (!groupSet) {
            return await client.reply(m.chat, global.status.fail, m)
         }

         const type = command.toLowerCase()
         if (!isModerationKey(type)) {
            return await client.reply(m.chat, global.status.wrong, m)
         }

         if (!isBotAdmin && BOT_ADMIN_REQUIRED.test(type)) {
            return await client.reply(m.chat, global.status.botAdmin, m)
         }

         const [opt] = args ?? []
         const option = opt?.toLowerCase()

         if (!option || !['on', 'off'].includes(option)) {
            return await client.reply(
               m.chat,
               `❌ *Current status* : [ ${groupSet[type] ? 'ON' : 'OFF'} ] (Enter *On* or *Off*)`,
               m
            )
         }

         const status = option === 'on'
         const stateText = status ? 'activated' : 'inactivated'

         if (groupSet[type] === status) {
            return await client.reply(
               m.chat,
               Utils.texted('bold', `❌ ${Utils.ucword(command)} has been ${stateText} previously.`),
               m
            )
         }

         groupSet[type] = status
         return await client.reply(
            m.chat,
            Utils.texted('bold', `✅ ${Utils.ucword(command)} has been ${stateText} successfully.`),
            m
         )
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   admin: true,
   group: true
}
