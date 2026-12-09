import { models } from '../../../lib/models.js'
import { compileWordListRegex } from '../../../lib/security.js'
import type { PluginDefinition } from '../../../types/bot.js'

export const run: PluginDefinition = {
   async: async (m, {
      client,
      body,
      groupSet,
      setting,
      isAdmin,
      isBotAdmin,
      Utils
   }) => {
      try {
         if (!groupSet?.filter || isAdmin || !isBotAdmin || m.fromMe || !body || !setting?.toxic?.length) {
            return
         }

         const toxicRegex = compileWordListRegex(setting.toxic)
         if (!toxicRegex || !toxicRegex.test(body)) return

         if (!groupSet.member) groupSet.member = {}
         let member = Utils.getMemberBySender?.(groupSet.member, m.sender) ?? groupSet.member[m.sender]
         if (!member) {
            member = {
               ...models.member,
               jid: m.sender,
               lid: m.key?.participant ?? null
            }
            groupSet.member[m.sender] = member
         }

         member.warning = (member.warning || 0) + 1
         const warning = member.warning

         await client.message
            .send(m.chat, {
               type: 'revoke',
               target: {
                  remoteJid: m.chat,
                  fromMe: false,
                  id: m.key?.id || m.id,
                  participant: m.sender
               }
            })
            .catch(() => null)

         if (warning >= 5) {
            await client.reply(m.chat, Utils.texted('bold', '❌ Warning : [ 5 / 5 ], goodbye ~~'), m)
            await client.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
            member.warning = 0
         } else {
            await client.reply(
               m.chat,
               `乂  *W A R N I N G*\n\nYou received a warning : [ ${warning} / 5 ]\nIf you reach 5 warnings, you will be automatically removed from the group.`,
               m
            )
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   group: true
}
