import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   async: async (m, { client, Utils }) => {
      try {
         if (m.fromMe) return

         const rawTargets: string[] = [...(m.mentionedJid ?? [])]
         if (m.quoted?.sender) rawTargets.push(m.quoted.sender)
         const targets = [...new Set(rawTargets)]
         if (!targets.length) return

         const notifiedUsers = new Set<string>()

         for (const jid of targets) {
            const user = global.db.users.find((v) => v.jid === jid || v.lid === jid)
            if (!user || !user.afk || user.afk < 0 || notifiedUsers.has(user.jid)) continue

            notifiedUsers.add(user.jid)
            const duration = Utils.toTime(Date.now() - user.afk)
            const reason = user.afkReason || '-'
            const text = `*Away From Keyboard* : @${user.jid.split('@')[0]}\n• *Reason* : ${reason}\n• *During* : [ ${duration} ]`

            await client.reply(m.chat, text, m)
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   group: true
}
