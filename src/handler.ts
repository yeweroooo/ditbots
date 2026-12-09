import path from 'node:path'
import { Config, Cooldown, Spam, Utils } from '@neoxr/zapo'
import type {
   HandlerContext,
   PluginContext,
   PluginDefinition,
   PluginExport,
   ZapoMessage,
   ZapoSocket
} from './types/bot.js'
import { BoundedTtlMap } from './lib/cache.js'
import './lib/functions.js'
import { models } from './lib/models.js'
import schema from './lib/schema.js'
import { compileWordListRegex, isAuthorizedOwner } from './lib/security.js'

interface TypoSession {
   commands: string[]
   prefix: string
   text: string
   args: string[]
   quoted: ZapoMessage | null
}

const TYPO_TTL_MS = 180_000
const MAX_TYPO_SESSIONS = 500
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000
const EXCLUDED_EVENTS = new Set(['anti_link', 'anti_tagall', 'anti_virtex', 'filter'])

let cooldownInstance: Cooldown | null = null
let spamInstance: Spam | null = null

export const typoSessions = new BoundedTtlMap<string, TypoSession>({
   maxSize: MAX_TYPO_SESSIONS,
   ttlMs: TYPO_TTL_MS
})

function getSpamGuards(): { cooldown: Cooldown; spam: Spam } {
   if (!cooldownInstance) {
      cooldownInstance = new Cooldown(Config.cooldown ?? 3)
   }
   if (!spamInstance) {
      spamInstance = new Spam({
         RESET_TIMER: Config.cooldown ?? 3,
         HOLD_TIMER: Config.timeout ?? 1_800_000,
         HOLD_THRESHOLD: Config.hold_threshold ?? 2,
         PERMANENT_THRESHOLD: Config.permanent_threshold ?? 3,
         NOTIFY_THRESHOLD: Config.notify_threshold ?? 4,
         BANNED_THRESHOLD: Config.banned_threshold ?? 5
      })
   }
   return { cooldown: cooldownInstance, spam: spamInstance }
}

export function disposeHandler(): void {
   typoSessions.dispose()
   cooldownInstance?.destroy()
   cooldownInstance = null
   spamInstance?.destroy()
   spamInstance = null
}

function toRunList(run: PluginExport | undefined): PluginDefinition[] {
   if (!run) return []
   return Array.isArray(run) ? run : [run]
}

function matchesCommandList(list: string[] | string | undefined, target: string): boolean {
   if (!list) return false
   return Array.isArray(list) ? list.includes(target) : list === target
}

function cleanupStaleGroupMembers(groupSet: ReturnType<typeof global.db.groups.get>): void {
   if (!groupSet?.member) return
   const now = Date.now()
   groupSet.activity = now

   for (const jid of Object.keys(groupSet.member)) {
      const member = groupSet.member[jid]
      if (!member) continue
      const lastseen = member.lastseen ? new Date(member.lastseen).getTime() : 0
      if (member.left && (!lastseen || now - lastseen > TWO_DAYS_MS)) {
         delete groupSet.member[jid]
      }
   }
}

export default async function handleMessage(
   client: ZapoSocket,
   context: HandlerContext
): Promise<void> {
   try {
      const { store, m, system, connector } = context
      let { body, prefix, plugins, commands, args, command, text, prefixes, core } = context

      const [groupMetadata, blockList] = await Promise.all([
         m.isGroup && client.groupMetadata
            ? client.groupMetadata(m.chat)
            : Promise.resolve({} as Partial<{ participants: never[] }>),
         client.privacy.getBlocklist().then((res) => res?.jids ?? []).catch(() => [] as string[])
      ])

      schema(m, Config)

      const groupSet = global.db.groups.get(m.chat)!
      const chats = global.db.chats.get(m.chat)
      const users = global.db.users.get(m.sender)!
      const setting = global.db.setting

      const meNumber = client.decodeJid(client.getCredentials()?.meJid).replace(/@.+/, '')
      const owners = [meNumber, Config.owner, ...(setting.owners ?? [])].filter(Boolean)
      const isOwner = isAuthorizedOwner(
         m.sender,
         m.key?.participant,
         owners,
         (phone) => Utils.validatePhone(phone).valid
      )

      const isPrem = Boolean(users?.premium || isOwner)
      const rawParticipants = groupMetadata?.participants ?? []
      const participants = m.isGroup ? client.getParticiapantsJid(rawParticipants) : []
      const admins = m.isGroup ? client.getGroupAdmins(rawParticipants) : []
      const isAdmin = m.isGroup ? admins.includes(m.sender) : false
      const isBotAdmin = m.isGroup
         ? admins.includes(client.decodeJid(client.getCredentials()?.meJid))
         : false

      if (body && !Number.isNaN(Number(body)) && typoSessions.has(m.sender)) {
         const session = typoSessions.get(m.sender)
         const choice = parseInt(body, 10) - 1

         if (session?.commands?.[choice]) {
            const selectedCommand = session.commands[choice]
            command = selectedCommand
            prefix = session.prefix
            text = session.text || ''
            args = session.args || []
            body = prefix + command + (text ? ` ${text}` : '')

            if (session.quoted) {
               m.quoted = session.quoted
            }

            context.command = command
            context.prefix = prefix
            context.body = body
            context.args = args
            context.text = text
            if (context.core) {
               context.core.prefix = prefix
               context.core.command = command
            }

            typoSessions.delete(m.sender)
            await client.reply(m.chat, `🚀 Executing *${prefix + command}*...`, m)
         }
      }

      const { cooldown, spam } = getSpamGuards()
      const isSpam = spam.detection(client, m, {
         prefix,
         command,
         commands,
         users,
         cooldown,
         show: 'all',
         banned_times: users?.ban_times,
         exception: isOwner || isPrem,
         store
      })

      const activePlugins = Object.fromEntries(
         Object.entries(plugins).filter(
            ([dir]) => !setting.pluginDisable.includes(path.basename(dir, path.extname(dir)))
         )
      )

      if (setting.online) {
         void client.message.sendReceipt(m, { type: 'read' }).catch(() => {})
      }

      if (!setting.multiprefix) setting.noprefix = false
      if (setting.debug && !m.fromMe && isOwner) {
         void client.reply(m.chat, Utils.jsonFormat(m), m)
      }
      if (m.isGroup && groupSet) {
         cleanupStaleGroupMembers(groupSet)
      }

      if (users && !users.lid) {
         users.lid = m.rawNode?.attrs?.participant ?? m.rawNode?.attr?.from ?? null
      }

      if (chats) {
         chats.chat += 1
         chats.lastseen = Date.now()
      }

      if (m.isGroup && !m.fromMe && groupSet) {
         const now = Date.now()
         const member = Utils.getMemberBySender(groupSet.member, m.sender)

         if (member) {
            if (!member.jid) member.jid = m.sender
            if (!member.lid) member.lid = m.key?.participant ?? null
            member.lastseen = now

            if (member.afk > -1) {
               void client
                  .reply(
                     m.chat,
                     `You are back online after being offline for : ${Utils.texted('bold', Utils.toTime(Date.now() - member.afk))}\n\n• ${Utils.texted('bold', 'Reason')}: ${member.afkReason || '-'}`,
                     m
                  )
                  .then(() => {
                     member.afk = -1
                     member.afkReason = ''
                     member.afkObj = {}
                  })
                  .catch(() => {})
            }
         } else {
            groupSet.member[m.sender] = {
               ...models.member,
               jid: m.sender,
               lid: m.key?.participant ?? null
            }
         }
      }

      if (
         body &&
         !setting.self &&
         core?.prefix !== setting.onlyprefix &&
         core?.command &&
         commands.includes(core.command) &&
         !setting.multiprefix &&
         !(Config.evaluate_chars ?? []).includes(core.command)
      ) {
         await client.reply(
            m.chat,
            `❌ *Incorrect prefix!*, this bot uses prefix : *[ ${setting.onlyprefix} ]*\n\n➠ ${setting.onlyprefix + core.command} ${text || ''}`,
            m
         )
         return
      }

      const matcher = Utils.matcher(command, commands).filter((v) => v.accuracy >= 60)
      if (prefix && !commands.includes(command) && matcher.length > 0 && !setting.self) {
         if (!m.isGroup || (m.isGroup && !groupSet?.mute)) {
            const mime = m.quoted ? m.quoted.mtype : m.mtype
            const isMedia = /image|video|sticker|audio|document/.test(mime)
            const suggestions = matcher.slice(0, 3)

            typoSessions.set(m.sender, {
               commands: suggestions.map((v) => v.string),
               prefix,
               text,
               args,
               quoted: m.quoted ? m.quoted : isMedia ? m : null
            })

            const listLines = suggestions
               .map((v, i) => `*${i + 1}.* ${prefix + v.string} (${v.accuracy}%)`)
               .join('\n')
            const caption =
               `❌ *Command not found.* Did you mean :\n\n${listLines}\n\n` +
               `> Reply with the *number* to execute. (Expires in 3 minutes)`

            await client.reply(m.chat, caption, m)
            return
         }
      }

      const isValidCommandInvoke = Boolean(
         (body && prefix && commands.includes(command) && setting.multiprefix && setting.prefix.includes(prefix)) ||
            (body && !prefix && commands.includes(command) && setting.noprefix) ||
            (body && prefix && commands.includes(command) && !setting.multiprefix && setting.onlyprefix === prefix) ||
            (body && !prefix && commands.includes(command) && (Config.evaluate_chars ?? []).includes(command))
      )

      if (isValidCommandInvoke) {
         if (setting.error.includes(command)) {
            await client.reply(
               m.chat,
               Utils.texted('bold', `❌ Command _${(prefix || '') + command}_ disabled.`),
               m
            )
            return
         }

         if (!m.isGroup && (Config.blocks ?? []).some((no) => m.sender?.startsWith(no))) {
            await client.updateBlockStatus(m.sender, 'block')
            return
         }

         if (commands.includes(command)) {
            users.hit += 1
            users.usebot = Date.now()
            Utils.hitstat(command, m.sender)
         }

         const toxicPattern = compileWordListRegex(setting.toxic ?? [])

         for (const [pluginPath, pluginData] of Object.entries(activePlugins)) {
            const name = path.basename(pluginPath, path.extname(pluginPath))
            for (const cmd of toRunList(pluginData?.run)) {
               if (!cmd.usage) continue
               const turn = matchesCommandList(cmd.usage, command)
               const turnHidden = matchesCommandList(cmd.hidden, command)
               if (!turn && !turnHidden) continue

               if ((m.fromMe && m.isBot) || /broadcast|newsletter/.test(m.chat)) continue

               let allowed = true

               if (setting.self && !isOwner && !m.fromMe) allowed = false

               if (
                  allowed &&
                  !m.isGroup &&
                  !['owner'].includes(name) &&
                  chats &&
                  !isPrem &&
                  !users.banned &&
                  Date.now() - chats.lastchat < Config.timeout
               ) {
                  allowed = false
               }

               if (
                  allowed &&
                  !m.isGroup &&
                  !['owner', 'premium'].includes(name) &&
                  chats &&
                  !isPrem &&
                  !users.banned &&
                  setting.groupmode
               ) {
                  allowed = false
               }

               if (
                  allowed &&
                  !['me', 'owner', 'exec'].includes(name) &&
                  users &&
                  (users.banned || Date.now() - users.ban_temporary < Config.timeout)
               ) {
                  await client.reply(
                     m.chat,
                     Utils.texted('bold', `⚠️ ${isSpam?.msg || 'You are temporarily banned.'}`),
                     m
                  )
                  allowed = false
               }

               if (allowed && m.isGroup && !['activation', 'groupinfo'].includes(name) && groupSet?.mute) {
                  allowed = false
               }

               if (allowed && cmd.owner && !isOwner) {
                  await client.reply(m.chat, global.status.owner, m)
                  allowed = false
               }

               if (allowed && cmd.restrict && !isPrem && !isOwner && text && toxicPattern?.test(text)) {
                  await client.reply(
                     m.chat,
                     '⚠️ You violated the *Terms & Conditions* of using bots by using blacklisted keywords, as a penalty for your violation being blocked and banned.',
                     m
                  )
                  users.banned = true
                  await client.updateBlockStatus(m.sender, 'block')
                  allowed = false
               }

               if (allowed && setting.antispam && isSpam && /(BANNED|NOTIFY)/.test(isSpam.state)) {
                  await client.reply(m.chat, Utils.texted('bold', `⚠️ ${isSpam.msg}`), m)
                  allowed = false
               }

               if (allowed && setting.antispam && isSpam && /HOLD/.test(isSpam.state)) {
                  allowed = false
               }

               if (allowed && cmd.premium && !isPrem) {
                  await client.reply(m.chat, global.status.premium, m)
                  allowed = false
               }

               if (allowed && cmd.limit && users.limit < 1) {
                  await client.reply(
                     m.chat,
                     '⚠️ You reached the limit and will be reset at 00.00\n\nTo get more limits upgrade to premium plans.',
                     m
                  )
                  users.premium = false
                  allowed = false
               }

               let limitCost = 0
               if (allowed && cmd.limit) {
                  limitCost = typeof cmd.limit === 'number' ? cmd.limit : 1
                  if (users.limit < limitCost) {
                     await client.reply(
                        m.chat,
                        Utils.texted('bold', '⚠️ Your limit is not enough to use this feature, will be reset at 00.00.'),
                        m
                     )
                     allowed = false
                  }
               }

               if (!allowed) continue

               if (cmd.group && !m.isGroup) {
                  await client.reply(m.chat, global.status.group, m)
                  continue
               }
               if (cmd.botAdmin && !isBotAdmin) {
                  await client.reply(m.chat, global.status.botAdmin, m)
                  continue
               }
               if (cmd.admin && !isAdmin) {
                  await client.reply(m.chat, global.status.admin, m)
                  continue
               }
               if (cmd.private && m.isGroup) {
                  await client.reply(m.chat, global.status.private, m)
                  continue
               }

               const pluginParams: PluginContext = {
                  client,
                  args,
                  text,
                  body,
                  isPrefix: prefix,
                  prefixes,
                  command,
                  groupMetadata,
                  participants,
                  users,
                  chats,
                  groupSet,
                  setting,
                  isOwner,
                  isAdmin,
                  isBotAdmin,
                  plugins: activePlugins,
                  Config,
                  blockList,
                  ctx: context,
                  store,
                  system,
                  connector,
                  Utils,
                  limitter: () => {}
               }

               if (limitCost > 0) {
                  const reservation = { cost: limitCost, committed: false }
                  users.limit -= limitCost
                  pluginParams.limitter = () => {
                     reservation.committed = true
                  }

                  cmd.async(m, pluginParams)
                     .catch((e) => {
                        console.error(e)
                        return client.reply(m.chat, global.status.error, m)
                     })
                     .finally(() => {
                        if (!reservation.committed) users.limit += reservation.cost
                     })
               } else {
                  cmd.async(m, pluginParams).catch((e) => {
                     console.error(e)
                     return client.reply(m.chat, global.status.error, m)
                  })
               }
            }
         }
         return
      }

      for (const [pluginPath, pluginData] of Object.entries(activePlugins)) {
         const name = path.basename(pluginPath, path.extname(pluginPath))
         for (const event of toRunList(pluginData?.run)) {
            if (event.usage) continue

            if ((m.fromMe && m.isBot) || /broadcast|newsletter/.test(m.chat) || /pollUpdate/.test(m.mtype)) {
               continue
            }

            if (!m.isGroup && (Config.blocks ?? []).some((no) => m.sender?.startsWith(no))) {
               await client.updateBlockStatus(m.sender, 'block')
               return
            }

            if (setting.self && !EXCLUDED_EVENTS.has(event.pluginName || name) && !isOwner && !m.fromMe) {
               continue
            }

            if (
               !EXCLUDED_EVENTS.has(name) &&
               users &&
               (users.banned || Date.now() - users.ban_temporary < Config.timeout)
            ) {
               continue
            }

            if (!EXCLUDED_EVENTS.has(name) && groupSet?.mute) continue

            if (
               !m.isGroup &&
               name !== 'auto_download' &&
               chats &&
               !isPrem &&
               !users.banned &&
               Date.now() - chats.lastchat < Config.timeout
            ) {
               continue
            }

            if (!m.isGroup && setting.groupmode && name !== 'system_ev' && name !== 'auto_download' && !isPrem) {
               continue
            }

            if (setting.antispam && isSpam && /(NOTIFY)/.test(isSpam.state)) {
               await client.reply(m.chat, Utils.texted('bold', `⚠️ ${isSpam.msg}`), m)
               return
            }

            if (setting.antispam && isSpam && /HOLD/.test(isSpam.state)) continue
            if (event.error) continue
            if (event.owner && !isOwner) continue
            if (event.group && !m.isGroup) continue

            const linksInBody = body ? Utils.generateLink(body) : null
            const hasSocmedLink = Boolean(linksInBody?.some((v) => Utils.socmed(v)))

            if (event.limit && !event.game && users.limit < 1 && hasSocmedLink) {
               await client.reply(
                  m.chat,
                  '⚠️ You reached the limit and will be reset at 00.00\n\nTo get more limits upgrade to premium plan.',
                  m
               )
               users.premium = false
               users.expired = 0
               return
            }

            if (event.botAdmin && !isBotAdmin) continue
            if (event.admin && !isAdmin) continue
            if (event.private && m.isGroup) continue
            if (event.download && !setting.autodownload && hasSocmedLink) continue

            const limitter = event.limit
               ? () => {
                    users.limit -= 1
                 }
               : () => {}

            event
               .async(m, {
                  client,
                  body,
                  args,
                  text,
                  isPrefix: prefix,
                  prefixes,
                  command,
                  groupMetadata,
                  participants,
                  users,
                  chats,
                  groupSet,
                  setting,
                  isOwner,
                  isAdmin,
                  isBotAdmin,
                  plugins: activePlugins,
                  Config,
                  blockList,
                  ctx: context,
                  store,
                  system,
                  connector,
                  Utils,
                  limitter
               })
               .catch((e) => {
                  console.error(e)
                  return client.reply(m.chat, global.status.error, m)
               })
         }
      }
   } catch (e) {
      console.error('\x1b[1;91m[HANDLER]:\x1b[0m', e)
   }
}
