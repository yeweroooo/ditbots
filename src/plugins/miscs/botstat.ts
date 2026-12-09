import path from 'node:path'
import { format } from 'date-fns'
import type {
   PluginDefinition,
   SettingRecord,
   ZapoUtilsExtended
} from '../../types/bot.js'

interface StatsSummary {
   users: number
   chats: number
   groups: number
   banned: number
   premium: number
   hitstat: number
   commands: number
   tempSize: string
   uptime: string
}

function countPluginCommands(
   plugins: Record<string, { run: PluginDefinition | PluginDefinition[] }>
): number {
   let count = 0
   for (const prop of Object.values(plugins)) {
      const defs = Array.isArray(prop?.run) ? prop.run : prop?.run ? [prop.run] : []
      for (const def of defs) {
         if (def.usage) count += Array.isArray(def.usage) ? def.usage.length : 1
         if (def.hidden) count += Array.isArray(def.hidden) ? def.hidden.length : 1
      }
   }
   return count
}

function buildStatisticMessage(
   Utils: ZapoUtilsExtended,
   stats: StatsSummary,
   system: SettingRecord
): string {
   const formatCheck = (val: boolean): string => Utils.texted('bold', val ? '[ √ ]' : '[ × ]')
   const formatNum = (num: number): string => Utils.texted('bold', Utils.formatNumber(num))
   const bold = (text: string): string => Utils.texted('bold', text)

   const prefixText = system.multiprefix
      ? `( ${system.prefix.join(' ')} )`
      : `( ${system.onlyprefix} )`

   const resetAt = format(Date.now(), 'dd/MM/yy HH:mm')
   let botStats = ''
   botStats += `${formatNum(stats.groups)} Groups Joined\n`
   botStats += `${formatNum(stats.chats)} Personal Chats\n`
   botStats += `${formatNum(stats.users)} Users In Database\n`
   botStats += `${formatNum(stats.banned)} Users Banned\n`
   botStats += `${formatNum(stats.premium)} Premium Users\n`
   botStats += `${formatNum(stats.hitstat)} Commands Hit\n`
   botStats += `${bold(stats.tempSize)} ./temp Folder\n`
   botStats += `${formatNum(stats.commands)} Available Commands`
   if (system.style !== 2) botStats += `\nRuntime : ${bold(stats.uptime)}`

   let systemStats = ''
   systemStats += `${formatCheck(system.autobackup)}  Auto Backup\n`
   systemStats += `${formatCheck(system.autodownload)}  Auto Download\n`
   systemStats += `${formatCheck(system.antispam)}  Anti Spam\n`
   systemStats += `${formatCheck(system.debug)}  Debug Mode\n`
   systemStats += `${formatCheck(system.groupmode)}  Group Mode\n`
   systemStats += `${formatCheck(system.online)}  Always Online\n`
   systemStats += `${formatCheck(system.notifier)}  Expiry Notification\n`
   systemStats += `${formatCheck(system.self)}  Self Mode\n`
   systemStats += `${formatCheck(system.noprefix)}  No Prefix\n`
   systemStats += `Prefix : ${bold(prefixText)}`
   if (system.style !== 2) systemStats += `\nReset At : ${resetAt}`

   if (system.style === 2) {
      let result = ''
      result += '–  *B O T S T A T*\n\n'
      result += `┌  ◦  ${botStats.replace(/\n/g, '\n│  ◦  ')}\n`
      result += `└  ◦  Runtime : ${bold(stats.uptime)}\n\n`
      result += '–  *S Y S T E M*\n\n'
      result += `┌  ◦  ${systemStats.replace(/\n/g, '\n│  ◦  ')}\n`
      result += `└  ◦  Reset At : ${resetAt}\n\n`
      result += `${global.footer}`
      return result.trim()
   }

   let result = ''
   result += '乂  *B O T S T A T*\n\n'
   result += `\t◦  ${botStats.replace(/\n/g, '\n\t◦  ')}\n\n`
   result += '乂  *S Y S T E M*\n\n'
   result += `\t◦  ${systemStats.replace(/\n/g, '\n\t◦  ')}\n\n`
   result += `${global.footer}`
   return result.trim()
}

export const run: PluginDefinition = {
   usage: ['botstat'],
   hidden: ['stat'],
   category: 'miscs',
   async: async (m, { client, setting, plugins, Utils }) => {
      try {
         try {
            const db = global.db
            const users = db.users.length
            const chats = db.chats.filter((v) => v.jid?.endsWith('lid')).length
            const groups = (await client.group.queryAllGroups())?.length ?? 0
            const banned = db.users.filter((v) => v.banned).length
            const premium = db.users.filter((v) => v.premium).length
            const hitstat = Object.values(db.statistic ?? {}).reduce(
               (sum, item) => sum + (item?.hitstat || 0),
               0
            )
            const tempBytes = await Utils.getFolderSize(path.resolve('./temp'))
            const tempSize = await Utils.formatSize(tempBytes)

            const stats: StatsSummary = {
               users,
               chats,
               groups,
               banned,
               premium,
               hitstat,
               commands: countPluginCommands(plugins),
               tempSize,
               uptime: Utils.toTime(process.uptime() * 1000)
            }

            await client.sendMessageModify(
               m.chat,
               buildStatisticMessage(Utils, stats, db.setting),
               m,
               {
                  largeThumb: true,
                  type: 'preview-link',
                  ratio: 'landscape',
                  thumbnail: Utils.isUrl(setting.cover)
                     ? setting.cover
                     : Buffer.from(setting.cover, 'base64'),
                  icon: setting.icon
                     ? Utils.isUrl(setting.icon)
                        ? setting.icon
                        : Buffer.from(setting.icon, 'base64')
                     : null
               }
            )
         } catch (error) {
            await client.reply(m.chat, Utils.jsonFormat(error), m)
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
