import type { PluginDefinition } from '../../types/bot.js'

interface SiderEntry {
   jid: string
   lastseen: number
}

const WEEK_MS = 7 * 86_400_000

export const run: PluginDefinition = {
   usage: ['sider'],
   use: '(option)',
   category: 'admin tools',
   async: async (m, { client, args, isPrefix, command, participants, isBotAdmin, groupSet, Utils }) => {
      try {
         if (!groupSet) {
            return await client.reply(m.chat, global.status.fail, m)
         }

         const members = (participants ?? [])
            .filter((v) => !v.admin)
            .map((v) => v.id)
            .filter(Boolean)
         const botJid = client.decodeJid(client.getCredentials()?.meJid)
         const now = Date.now()

         const sider1: SiderEntry[] = []
         const sider2: string[] = []

         for (const jid of members) {
            if (botJid && jid === botJid) continue

            const data = groupSet.member
               ? (groupSet.member[jid] ?? Utils.getMemberBySender(groupSet.member, jid))
               : null

            if (!data) {
               sider2.push(jid)
               continue
            }

            const lastseen =
               data.lastseen instanceof Date ? data.lastseen.getTime() : Number(data.lastseen)
            if (Number.isFinite(lastseen) && lastseen > 0 && now - lastseen > WEEK_MS) {
               sider1.push({ jid, lastseen })
            }
         }

         sider1.sort((a, b) => a.lastseen - b.lastseen)

         const [opt] = args ?? []
         if (opt === '-y') {
            if (!isBotAdmin) {
               return await client.reply(m.chat, global.status.botAdmin, m)
            }

            const targets = [...sider1.map((v) => v.jid), ...sider2]
            if (!targets.length) {
               return await client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ There are no siders in this group.'),
                  m
               )
            }

            for (const jid of targets) {
               await Utils.delay(2000)
               await client.groupParticipantsUpdate(m.chat, [jid], 'remove')
            }

            return await client.reply(
               m.chat,
               Utils.texted('bold', `✅ Done, ${targets.length} siders successfully removed.`),
               m
            )
         }

         if (!sider1.length && !sider2.length) {
            return await client.reply(
               m.chat,
               Utils.texted('bold', '❌ There are no siders in this group.'),
               m
            )
         }

         let caption = `乂  *S I D E R*\n\n`

         if (sider2.length) {
            caption += `“List of *${sider2.length}* members with no activity.”\n\n`
            caption += `${sider2.map((v) => `   ◦  @${v.replace(/@.+/, '')}`).join('\n')}\n\n`
         }

         if (sider1.length) {
            caption += `“List of *${sider1.length}* members not online for 1 week.”\n\n`
            caption += `${sider1
               .map(
                  (v) =>
                     `   ◦  @${v.jid.replace(/@.+/, '')}\n        *Lastseen* : ${Utils.toDate(now - v.lastseen).split('D')[0]} days ago`
               )
               .join('\n')}\n\n`
         }

         caption += `*Note* : This feature will be accurate once the bot has been in the group for 1 week. Send *${isPrefix + command} -y* to remove them.\n\n`
         caption += global.footer

         return await client.reply(m.chat, caption, m)
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   admin: true,
   group: true
}
