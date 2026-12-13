import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Client, Utils } from '@neoxr/zapo'
import colors from 'colors'
import type { HandlerContext, SystemAdapter, ZapoGroupMetadata, ZapoMessage, ZapoSocket } from '../types/bot.js'
import { AutoArchiveManager } from './auto-archive.js'
import Notifier from './notifier.js'

type HandlerFn = (client: ZapoSocket, context: HandlerContext) => Promise<void>

interface GroupEventPayload {
   jid?: string
   author?: string
   member?: string
   subject?: string
   action?: string
   groupMetadata?: Partial<ZapoGroupMetadata>
}

interface PresenceEventPayload {
   chat?: string
   user?: string
   type?: string
}

interface MessageDeletePayload {
   message?: ZapoMessage
}

function resolveHandlerPath(): string {
   const currentDir = path.dirname(fileURLToPath(import.meta.url))
   const compiledPath = path.resolve(currentDir, '../handler.js')
   return fs.existsSync(compiledPath) ? compiledPath : path.resolve(currentDir, '../handler.ts')
}

export default function registerExtraListeners(system: SystemAdapter, client: Client): () => void {
   let handler: HandlerFn | null = null
   const unwatchHandler = Utils.watchThisFile(resolveHandlerPath(), (mod) => {
      if (typeof mod.default === 'function') {
         handler = mod.default as HandlerFn
      }
   })

   const notify = new Notifier(client.sock, false)
   notify.start()
   const autoArchive = new AutoArchiveManager(() => client.sock ?? null, {
      debug: Boolean(client.options.debug)
   })

   if (client.options.debug) {
      console.log(colors.yellow('[EXTRA LISTENERS] Registering extra listeners'))
   }

   client.on('stories', async (ctx) => {
      const msg = ctx.message as ZapoMessage | undefined
      if (!msg?.key) return
      if (msg.key.participant === client.sock.getCredentials()?.meLid) return

      const emoji = Utils.random(['🤣', '🥹', '😂', '😋', '😎', '🤓', '🤪', '🥳', '😠', '😱', '🤔'])
      await msg.react(emoji).catch(() => {})
   })

   client.on('presence', (ctx) => {
      const { chat, user, type } = ctx as unknown as PresenceEventPayload
      if (!global.db || !chat || !user || !type) return

      if (chat.endsWith('g.us')) {
         const group = global.db.groups.get(chat)
         if (!group) return

         const users = global.db.users.get(user)
         if ((type === 'composing' || type === 'recording') && users && users.afk > 1) {
            void client.sock
               .reply(
                  chat,
                  `System detects activity from @${user.replace(/@.+/, '')} after being offline for : ${Utils.texted('bold', Utils.toTime(Date.now() - (users.afk || 0)))}\n\n➠ ${Utils.texted('bold', 'Reason')} : ${users.afkReason || '-'}`,
                  users.afkObj as unknown as ZapoMessage
               )
               .then(() => {
                  users.afk = -1
                  users.afkReason = ''
                  users.afkObj = {}
               })
               .catch(() => {})
         }
      }
   })

   client.on('message', (ctx) => {
      const payload = ctx as unknown as HandlerContext
      const incomingChat = payload.m?.chat
      if (incomingChat && !payload.m?.fromMe && !payload.m?.key?.fromMe) {
         autoArchive.schedule(incomingChat)
      }
      if (!handler) return
      handler(client.sock, { ...payload, system, connector: client }).catch(console.error)
   })

   client.on('group.add', async (ctx) => {
      const { jid, author, member, subject, groupMetadata } = ctx as unknown as GroupEventPayload
      if (jid) {
         autoArchive.schedule(jid)
      }
      if (!jid || !author || !member || !subject || !global.db) return

      const group = global.db.groups.get(jid)
      if (!group) return

      const entry = Object.entries(group.member ?? {}).find(
         ([key, value]) => key === member || value?.jid === member || value?.lid === member
      )

      if (group.norejoin && entry?.[1]?.left) {
         const [memberKey, memberData] = entry
         const admins = client.sock.getGroupAdmins(groupMetadata?.participants ?? [])
         const isBotAdmin = admins.includes(client.sock.decodeJid(client.sock.getCredentials()?.meJid))

         if (isBotAdmin) {
            await client.sock.groupParticipantsUpdate(jid, [memberData.jid || member], 'remove')
            delete group.member[memberKey]
            if (memberData.jid) delete group.member[memberData.jid]
            if (memberData.lid) delete group.member[memberData.lid]
            return
         }
      }

      if (group.welcome) {
         const caption = (group.text_welcome || 'Thanks +tag for joining into +grup group.')
            .replace('+tag', `@${member.split('@')[0]}`)
            .replace('+grup', subject)

         const avatar = await client.sock.profilePicture?.(member)
         const iconSetting = global.db.setting.icon
         const icon = iconSetting
            ? Utils.isUrl(iconSetting)
               ? iconSetting
               : Buffer.from(iconSetting, 'base64')
            : null

         await client.sock.sendMessageModify(jid, caption, null, {
            largeThumb: true,
            thumbnail: avatar,
            type: 'preview-link',
            ratio: 'square',
            url: global.db.setting.link,
            icon
         })
      }
   })

   client.on('group.remove', async (ctx) => {
      const { jid, author, member, subject } = ctx as unknown as GroupEventPayload
      if (!jid || !author || !member || !subject || !global.db) return

      const group = global.db.groups.get(jid)
      if (!group) return

      const entry = Object.entries(group.member ?? {}).find(
         ([key, value]) => key === member || value?.jid === member || value?.lid === member
      )

      if (entry) {
         entry[1].left = true
      }

      if (group.left) {
         const caption = (group.text_left || 'Good bye +tag')
            .replace('+tag', `@${member.split('@')[0]}`)
            .replace('+grup', subject)

         const avatar = await client.sock.profilePicture?.(member)
         const iconSetting = global.db.setting.icon
         const icon = iconSetting
            ? Utils.isUrl(iconSetting)
               ? iconSetting
               : Buffer.from(iconSetting, 'base64')
            : null

         await client.sock.sendMessageModify(jid, caption, null, {
            largeThumb: true,
            thumbnail: avatar,
            type: 'preview-link',
            ratio: 'square',
            url: global.db.setting.link,
            icon
         })
      }
   })

   client.on('group.promote', async (ctx) => {
      const { jid, author, member } = ctx as unknown as GroupEventPayload
      if (!jid || !author || !member || !global.db) return

      const group = global.db.groups.get(jid)
      if (group?.actinfo) {
         const authorNum = author.split('@')[0]
         const memberNum = member.split('@')[0]
         await client.sock.reply(jid, `▲ @${authorNum} promoted @${memberNum} to admin.`)
      }
   })

   client.on('group.demote', async (ctx) => {
      const { jid, author, member } = ctx as unknown as GroupEventPayload
      if (!jid || !author || !member || !global.db) return

      const group = global.db.groups.get(jid)
      if (group?.actinfo) {
         const authorNum = author.split('@')[0]
         const memberNum = member.split('@')[0]
         await client.sock.reply(jid, `▼ @${authorNum} demoted @${memberNum} from admin.`)
      }
   })

   client.on('group.request', (ctx) => {
      const { jid, author, action } = ctx as unknown as GroupEventPayload
      if (!jid || !author || !global.db) return

      const group = global.db.groups.get(jid)
      if (group?.actinfo) {
         const authorNum = author.split('@')[0]
         if (action === 'revoked') {
            void client.sock.reply(jid, `− @${authorNum} has cancelled their request to join.`)
         } else if (action === 'created') {
            void client.sock.reply(jid, `+ @${authorNum} is requesting to join this group.`)
         }
      }
   })

   client.on('message.delete', async (ctx) => {
      const { message } = ctx as unknown as MessageDeletePayload
      if (!message?.chat || !global.db) return

      const group = global.db.groups.get(message.chat)
      if (group?.antidelete && !/status|newsletter/i.test(message.chat)) {
         await client.sock.message.send(message.chat, message.message, { forward: { score: 4 } })
      }
   })

   return () => {
      autoArchive.dispose()
      notify.stop()
      unwatchHandler()
   }
}
