import { format } from 'date-fns'
import init from '../../lib/init.js'
import { models } from '../../lib/models.js'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['groups'],
   category: 'miscs',
   async: async (m, { client, isPrefix, Utils }) => {
      try {
         const groups = global.db.groups
         const participatingGroups = await client.group.queryAllGroups()
         if (!participatingGroups?.length) {
            return client.reply(m.chat, '❌ Bot has not joined any groups yet.', m)
         }

         const now = Date.now()
         const currentTime = format(now, 'dd/MM/yy HH:mm:ss')
         const visibleGroups = participatingGroups.filter((v) => !v.isClosedCommunity)

         const groupDetails = visibleGroups
            .map((_group, i) => {
               const groupJid = typeof _group.jid === 'string' ? _group.jid : _group.id
               const subject = _group.subject ?? 'Unknown Group'
               const participants = _group.participants
               const entry = groups.find((g) => g.jid === groupJid)

               if (entry) {
                  const expiryStatus = entry.stay
                     ? 'FOREVER'
                     : entry.expired === 0
                        ? 'NOT SET'
                        : Utils.timeReverse(entry.expired - now)
                  const memberCount = participants?.length || 0
                  const muteStatus = entry.mute ? 'OFF' : 'ON'

                  return (
                     `›  *${i + 1}.* ${subject}\n` +
                     `   *💳* : ${groupJid.split('@')[0]}\n` +
                     `   ${expiryStatus} | ${memberCount} | ${muteStatus} | ${currentTime}`
                  )
               }

               groups.push({
                  jid: groupJid,
                  ...init.getModel(models.groups)
               })

               return (
                  `›  *${i + 1}.* ${subject}\n` +
                  `   *💳* : ${groupJid.split('@')[0]}\n` +
                  '   *✅ NEW - Added to database, details will show on next run.*'
               )
            })
            .join('\n\n')

         let caption = '乂  *G R O U P - L I S T*\n\n'
         caption += `*“Bot has joined ${participatingGroups.length} groups, send _${isPrefix}gc_ or _${isPrefix}gcopt_ to show all setup options.”*\n\n`
         caption += groupDetails
         caption += `\n\n${global.footer}`

         await client.reply(m.chat, caption, m)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
