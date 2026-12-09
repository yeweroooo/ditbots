import type { PluginDefinition, SettingRecord } from '../../types/bot.js'

type BooleanSettingKey =
   | 'autobackup'
   | 'autodownload'
   | 'antispam'
   | 'debug'
   | 'groupmode'
   | 'multiprefix'
   | 'noprefix'
   | 'online'
   | 'self'
   | 'notifier'

const BOOLEAN_SETTINGS: Record<string, BooleanSettingKey> = {
   autobackup: 'autobackup',
   autodownload: 'autodownload',
   antispam: 'antispam',
   debug: 'debug',
   groupmode: 'groupmode',
   multiprefix: 'multiprefix',
   noprefix: 'noprefix',
   online: 'online',
   self: 'self',
   notifier: 'notifier'
}

export const run: PluginDefinition = {
   usage: [
      'autobackup',
      'autodownload',
      'antispam',
      'debug',
      'groupmode',
      'multiprefix',
      'noprefix',
      'online',
      'self',
      'notifier'
   ],
   use: 'on / off',
   category: 'owner',
   async: async (m, { client, args, command, setting, Utils }) => {
      try {
         const type = command.toLowerCase()
         if (!Object.hasOwn(BOOLEAN_SETTINGS, type)) {
            return client.reply(m.chat, global.status.error, m)
         }
         const settingKey = BOOLEAN_SETTINGS[type]

         const [opt] = args || []
         const option = opt?.toLowerCase()

         if (!option || !['on', 'off'].includes(option)) {
            return client.reply(
               m.chat,
               `❌ *Current status* : [ ${setting[settingKey] ? 'ON' : 'OFF'} ] (Enter *On* or *Off*)`,
               m
            )
         }

         const status = option === 'on'
         const stateText = status ? 'activated' : 'inactivated'

         if (setting[settingKey] === status) {
            return client.reply(
               m.chat,
               Utils.texted('bold', `❌ ${Utils.ucword(command)} has been ${stateText} previously.`),
               m
            )
         }

         setting[settingKey] = status
         await client.reply(
            m.chat,
            Utils.texted('bold', `✅ ${Utils.ucword(command)} has been ${stateText} successfully.`),
            m
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
