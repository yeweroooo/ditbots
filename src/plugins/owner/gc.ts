import { Converter } from '@neoxr/zapo'
import type { GroupRecord, PluginDefinition, ZapoSocket } from '../../types/bot.js'

// WeakMap avoids retaining disconnected sockets and clashing with ZapoSocket.groupsJid().
const groupListCache = new WeakMap<ZapoSocket, string[]>()

type GroupStatusSender = (
   jid: string,
   content: unknown,
   options?: Record<string, unknown>
) => Promise<unknown>

type GroupInviteCodeFn = (jid: string, format?: string) => Promise<string>
type GroupLeaveFn = (jids: readonly string[]) => Promise<unknown>

function areStringArraysEqual(a: string[], b: string[]): boolean {
   if (a.length !== b.length) return false
   const sortedA = [...a].sort()
   const sortedB = [...b].sort()
   return sortedA.every((val, idx) => val === sortedB[idx])
}

function randomHexColor(): string {
   return `#${Math.floor(Math.random() * 0xffffff)
      .toString(16)
      .padStart(6, '0')
      .toUpperCase()}`
}

export const run: PluginDefinition = {
   usage: ['gcopt', 'gc'],
   async: async (m, { client, args, isPrefix, command, setting, Config, Utils }) => {
      try {
         const cachedJids = groupListCache.get(client) ?? []
         const allGroups = await client.group.queryAllGroups()
         const fetchedGroups = allGroups
            .filter((v) => !v.isClosedCommunity)
            .map((v) => (typeof v.jid === 'string' ? v.jid : v.id))
            .filter((jid): jid is string => Boolean(jid))

         const activeJids =
            fetchedGroups.length > 0 && !areStringArraysEqual(fetchedGroups, cachedJids)
               ? fetchedGroups
               : cachedJids
         groupListCache.set(client, activeJids)

         const [noArg, option] = args
         const index = noArg ? Number(noArg) : Number.NaN
         if (!noArg || !Number.isInteger(index) || index < 1) {
            return client.reply(m.chat, explain(isPrefix, command), m)
         }

         const targetGroupJid = activeJids[index - 1]
         const group = targetGroupJid
            ? global.db.groups?.find((v) => v.jid === targetGroupJid)
            : undefined
         if (!group) {
            return client.reply(m.chat, Utils.texted('bold', '❌ Group not found.'), m)
         }

         if (!client.groupMetadata) {
            return client.reply(m.chat, global.status.error, m)
         }

         const metadata = await client.groupMetadata(group.jid)
         const id = (typeof metadata.jid === 'string' ? metadata.jid : metadata.id) || group.jid
         const subject = metadata.subject || 'Group'
         const participants = metadata.participants ?? []
         const picture = client.profilePicture ? await client.profilePicture(id) : undefined
         const admins = client.getGroupAdmins(participants)
         const isBotAdmin = admins.includes(client.decodeJid(client.getCredentials()?.meJid))

         const rawBody = (m.text || m.body || '').slice((isPrefix + command).length).trim()
         const dashIndex = rawBody.indexOf('-')
         const isTextMode = dashIndex !== -1 && rawBody.slice(0, dashIndex).trim() === String(index)
         const texts = isTextMode ? rawBody.slice(dashIndex + 1).trim() : ''

         if (isTextMode) {
            const sendGroupStatus = client.groupStatus as GroupStatusSender | undefined
            if (!sendGroupStatus) {
               return client.reply(m.chat, global.status.error, m)
            }

            const q = m.quoted ?? m
            const type = q.mtype
            const statusMeta = {
               private: {
                  name: Config.owner_name || 'ditbots',
                  emoji: '😈'
               }
            }

            if (/image|video/.test(type)) {
               await client.sendReact(m.chat, '🕒', m.key)
               const mediaInfo = client.message.get(q)
               if (!mediaInfo) {
                  return client.reply(m.chat, global.status.fail, m)
               }

               const message = {
                  [type]: {
                     ...mediaInfo,
                     ...(texts ? { caption: texts || q.text || '' } : {})
                  }
               }

               await sendGroupStatus(id, { message }, statusMeta)
               await client.sendReact(m.chat, '✅', m.key)
               return
            }

            if (/audio/.test(type)) {
               await client.sendReact(m.chat, '🕒', m.key)
               const origin = client.message.get(q)
               if (!origin) {
                  return client.reply(m.chat, global.status.fail, m)
               }

               let message: Record<string, unknown> = { [type]: origin }

               if (!origin.ptt) {
                  const buffer = await q.download()
                  if (!buffer) {
                     return client.reply(m.chat, global.status.fail, m)
                  }
                  const convert = await Converter.toPTT(buffer)
                  const result = await client.waUpload(convert, { type: 'audio' })
                  message = {
                     audioMessage: {
                        ...result,
                        mimetype: 'audio/ogg; codecs=opus',
                        ptt: true
                     }
                  }
               }

               await sendGroupStatus(id, { message }, statusMeta)
               await client.sendReact(m.chat, '✅', m.key)
               return
            }

            if (!texts) {
               return client.reply(m.chat, Utils.texted('bold', '❌ Text is required!'), m)
            }

            await client.sendReact(m.chat, '🕒', m.key)
            await sendGroupStatus(
               id,
               {
                  text: texts,
                  color: randomHexColor(),
                  background: randomHexColor()
               },
               statusMeta
            )
            await client.sendReact(m.chat, '✅', m.key)
            return
         }

         switch (true) {
            case option === 'open': {
               if (!isBotAdmin) {
                  return client.reply(
                     m.chat,
                     Utils.texted(
                        'bold',
                        `❌ Can't open ${subject} group link because the bot is not an admin.`
                     ),
                     m
                  )
               }
               await client.groupSettingUpdate(id, 'not_announcement')
               await client.reply(id, Utils.texted('bold', '❌ Group has been opened.'))
               await client.reply(
                  m.chat,
                  Utils.texted('bold', `✅ Successfully open ${subject} group.`),
                  m
               )
               break
            }

            case option === 'close': {
               if (!isBotAdmin) {
                  return client.reply(
                     m.chat,
                     Utils.texted(
                        'bold',
                        `❌ Can't close ${subject} group link because the bot is not an admin.`
                     ),
                     m
                  )
               }
               await client.groupSettingUpdate(id, 'announcement')
               await client.reply(id, Utils.texted('bold', '❌ Group has been closed.'))
               await client.reply(
                  m.chat,
                  Utils.texted('bold', `✅ Successfully close ${subject} group.`),
                  m
               )
               break
            }

            case option === 'mute': {
               group.mute = true
               await client.reply(
                  m.chat,
                  Utils.texted('bold', `✅ Bot successfully muted in ${subject} group.`),
                  m
               )
               break
            }

            case option === 'unmute': {
               group.mute = false
               await client.reply(
                  m.chat,
                  Utils.texted('bold', `✅ Bot successfully unmuted in ${subject} group.`),
                  m
               )
               break
            }

            case option === 'link': {
               if (!isBotAdmin) {
                  return client.reply(
                     m.chat,
                     Utils.texted(
                        'bold',
                        `❌ Can't get ${subject} group link because the bot is not an admin.`
                     ),
                     m
                  )
               }
               const inviteFn = client.groupInviteCode as unknown as GroupInviteCodeFn
               const link = await inviteFn(id, 'link')
               await client.reply(m.chat, link ?? '', m)
               break
            }

            case option === 'leave': {
               await client.reply(id, `✅ Good Bye! (${setting.link})`, null, {
                  mentions: participants.map((v) => v.jid || v.id).filter(Boolean)
               })
               const leaveGroupFn = client.group.leaveGroup as unknown as GroupLeaveFn
               await leaveGroupFn([id])
               Utils.removeItem(global.db.groups, group)
               await client.reply(
                  m.chat,
                  Utils.texted('bold', `✅ Successfully leave from ${subject} group.`),
                  m
               )
               break
            }

            case option === 'reset': {
               group.expired = 0
               group.stay = false
               await client.reply(
                  m.chat,
                  Utils.texted(
                     'bold',
                     `✅ Configuration of bot in the ${subject} group has been successfully reseted to default.`
                  ),
                  m
               )
               break
            }

            case option === 'forever': {
               group.expired = 0
               group.stay = true
               await client.reply(
                  m.chat,
                  Utils.texted('bold', `✅ Successfully set bot to stay forever in ${subject} group.`),
                  m
               )
               break
            }

            case Boolean(option?.endsWith('d')): {
               const rawDays = option.slice(0, -1)
               const days = Number(rawDays)
               if (!Number.isFinite(days) || days <= 0) {
                  return client.reply(m.chat, explain(isPrefix, command), m)
               }
               const now = Date.now()
               const durationMs = 86_400_000 * days
               group.expired += group.expired === 0 ? now + durationMs : durationMs
               group.stay = false
               await client.reply(
                  m.chat,
                  Utils.texted(
                     'bold',
                     `✅ Bot duration is successfully set to stay for ${rawDays} days in ${subject} group.`
                  ),
                  m
               )
               break
            }

            default: {
               const expiryLabel = group.stay
                  ? 'FOREVER'
                  : group.expired === 0
                     ? 'NOT SET'
                     : Utils.timeReverse(group.expired - Date.now())
               const icon = setting.icon
                  ? Utils.isUrl(setting.icon)
                     ? setting.icon
                     : Buffer.from(setting.icon, 'base64')
                  : null

               await client.sendMessageModify(
                  m.chat,
                  `${steal(Utils, {
                     name: subject,
                     member: participants.length,
                     time: expiryLabel,
                     admin: isBotAdmin,
                     group
                  })}\n\n${global.footer}`,
                  m,
                  {
                     largeThumb: true,
                     type: 'preview-link',
                     ratio: 'landscape',
                     thumbnail: picture,
                     icon
                  }
               )
            }
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}

interface StealSummary {
   name: string
   member: number
   time: string
   admin: boolean
   group: GroupRecord
}

function steal(
   Utils: { switcher: (value: boolean, onText: string, offText: string) => string },
   data: StealSummary
): string {
   return `乂  *S T E A L E R*

\t◦  *Name* : ${data.name}
\t◦  *Member* : ${data.member}
\t◦  *Expired* : ${data.time}
\t◦  *Status* : ${Utils.switcher(data.group.mute, 'OFF', 'ON')}
\t◦  *Bot Admin* : ${Utils.switcher(data.admin, '√', '×')}`
}

function explain(prefix: string, cmd: string): string {
   return `乂  *M O D E R A T I O N*

*1.* ${prefix + cmd} <no>
- to steal / get group info

*2.* ${prefix + cmd} <no> open
- to open the group allow all members to send messages

*3.* ${prefix + cmd} <no> close
- to close the group only admins can send messages

*4.* ${prefix + cmd} <no> mute
- to mute / turn off in the group

*5.* ${prefix + cmd} <no> unmute
- to unmute / turn on in the group

*6.* ${prefix + cmd} <no> link
- to get the group invite link, make sure the bot is an admin

*7.* ${prefix + cmd} <no> leave
- to leave the group

*8.* ${prefix + cmd} <no> reset
- to reset group configuration to default

*9.* ${prefix + cmd} <no> forever
- to make bots stay forever in the group

*10.* ${prefix + cmd} <no> 30d
- to set the duration of the bot in the group
Example : ${prefix + cmd} 2 1d

*11.* ${prefix + cmd} <no> - text or reply media (video, image, audio)
- to create a group status / story
Example : ${prefix + cmd} 2 - Hello World!

*NB* : Make sure you reply to messages containing group list to use this moderation options, send _${prefix}groups_ to show all group list.`
}
