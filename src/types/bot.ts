import type { RpgUserState, RpgWorldState } from '../lib/rpg/types.js'

export interface PairingConfig {
   state: boolean
   number: number | string
   code: string
}

export interface BotConfig {
   owner: string
   owner_name: string
   database: string
   limit: number
   ram_limit: string
   cpu_limit?: boolean
   cpu_threshold?: number
   max_upload: number
   max_upload_free: number
   cooldown: number
   timer: number
   timeout: number
   hold_threshold: number
   permanent_threshold: number
   notify_threshold: number
   banned_threshold: number
   blocks: string[]
   evaluate_chars: string[]
   pairing: PairingConfig
   debuging: boolean
   [key: string]: unknown
}

export interface UserRecord {
   jid: string
   lid: string | null
   name?: string
   limit: number
   limit_game?: number
   point?: number
   afk: number
   afkReason: string
   afkObj: Record<string, unknown>
   banned: boolean
   ban_temporary: number
   ban_times: number
   premium: boolean
   expired: number
   lastseen: number
   usebot?: number
   hit: number
   warning: number
   lastnotified: number
   rpg?: RpgUserState
   [key: string]: unknown
}

export interface GroupMemberRecord {
   jid?: string
   lid: string | null
   afk: number
   afkReason: string
   afkObj: Record<string, unknown>
   chat: number
   lastseen: number | Date
   warning: number
   left: boolean
   joined_at: number | Date
   [key: string]: unknown
}

export interface GroupRecord {
   jid: string
   autosticker: boolean
   activity: number
   antidelete: boolean
   antilink: boolean
   antivirtex: boolean
   antitagsw: boolean
   antitagall?: boolean
   actinfo: boolean
   norejoin: boolean
   filter: boolean
   left: boolean
   localonly: boolean
   mute: boolean
   member: Record<string, GroupMemberRecord>
   text_left: string
   text_welcome: string
   welcome: boolean
   expired: number
   stay: boolean
   lastnotified: number
   rpg?: RpgUserState
   [key: string]: unknown
}

export interface ChatRecord {
   jid: string
   chat: number
   lastchat: number
   lastseen: number
   [key: string]: unknown
}

export interface SettingRecord {
   autobackup: boolean
   autodownload: boolean
   antispam: boolean
   debug: boolean
   notifier: boolean
   error: string[]
   hidden: string[]
   pluginDisable: string[]
   receiver: string[]
   groupmode: boolean
   sk_pack: string
   sk_author: string
   self: boolean
   noprefix: boolean
   multiprefix: boolean
   prefix: string[]
   toxic: string[]
   online: boolean
   onlyprefix: string
   owners: string[]
   lastReset: number
   msg: string
   style: number
   cover: string
   icon: string | null
   link: string
   [key: string]: unknown
}

export interface StatisticEntry {
   hitstat: number
   today: number
   lasthit: number
   sender: string
}

export type DatabaseCollection<T extends { jid: string }> = T[] & {
   get: (jid: string) => T | undefined
}

export interface BotDatabase {
   users: DatabaseCollection<UserRecord>
   chats: DatabaseCollection<ChatRecord>
   groups: DatabaseCollection<GroupRecord>
   instance: Record<string, unknown>[]
   statistic: Record<string, StatisticEntry>
   sticker: Record<string, Record<string, unknown>>
   setting: SettingRecord
   rpg?: RpgWorldState
   [key: string]: unknown
}

export interface ZapoMessageKey {
   remoteJid?: string
   id?: string
   fromMe?: boolean
   participant?: string
   [key: string]: unknown
}

export interface ZapoMessage {
   id: string
   chat: string
   sender: string
   pushName?: string
   fromMe?: boolean
   isBot?: boolean
   isGroup: boolean
   mtype: string
   body?: string
   text?: string
   conversation?: string
   key: ZapoMessageKey
   msg?: Record<string, unknown> & {
      seconds?: number
      mimetype?: string
      url?: string
      contextInfo?: Record<string, unknown>
   }
   contextInfo?: {
      mentionedJid?: string[]
      participant?: string
      stanzaId?: string
      [key: string]: unknown
   }
   mentionedJid?: string[]
   quoted?: ZapoMessage | null
   rawNode?: {
      attrs?: Record<string, string | undefined>
      attr?: Record<string, string | undefined>
      [key: string]: unknown
   }
   albumMessage?: unknown
   expectedImageCount?: number
   message?: Record<string, unknown>
   messageAssociation?: unknown
   download: () => Promise<Buffer | null>
   reply: (text: string, options?: Record<string, unknown>) => Promise<unknown>
   react: (emoji: string) => Promise<unknown>
   [key: string]: unknown
}

export interface ZapoGroupParticipant {
   id: string
   lid?: string
   jid?: string
   admin?: 'admin' | 'superadmin' | string | null
   [key: string]: unknown
}

export interface ZapoGroupMetadata {
   id: string
   subject?: string
   desc?: string
   owner?: string
   participants: ZapoGroupParticipant[]
   announce?: boolean
   restrict?: boolean
   ephemeralDuration?: number
   [key: string]: unknown
}

export interface ZapoSocket {
   decodeJid: (jid: string | undefined) => string
   getCredentials: () => {
      meJid?: string
      meLid?: string
      signedIdentity?: unknown
      [key: string]: unknown
   } | null
   getParticiapantsJid: (participants: ZapoGroupParticipant[]) => ZapoGroupParticipant[]
   getGroupAdmins: (participants: ZapoGroupParticipant[]) => string[]
   groupMetadata?: (jid: string) => Promise<ZapoGroupMetadata>
   groupInviteCode: (jid: string) => Promise<string>
   groupParticipantsUpdate: (jid: string, participants: string[], action: string) => Promise<unknown>
   groupSettingUpdate: (jid: string, setting: string) => Promise<unknown>
   groupStatus?: (jid: string, content: unknown) => Promise<unknown>
   groupsJid?: () => Promise<string[]>
   group: {
      leaveGroup: (jid: string) => Promise<unknown>
      queryAllGroups: () => Promise<ZapoGroupMetadata[]>
      setDescription: (jid: string, desc: string) => Promise<unknown>
      setSubject: (jid: string, subject: string) => Promise<unknown>
      [key: string]: unknown
   }
   groupLeave?: (jid: string) => Promise<unknown>
   privacy: {
      getBlocklist: () => Promise<{ jids?: string[] } | null>
      [key: string]: unknown
   }
   message: {
      send: (jid: string, content: unknown, options?: Record<string, unknown>) => Promise<unknown>
      sendReceipt: (m: ZapoMessage, options: Record<string, unknown>) => Promise<unknown>
      get: (m: ZapoMessage) => {
         mimetype?: string
         name?: string
         fileName?: string
         caption?: string
         [key: string]: unknown
      } | null
      downloadBuffer: (m: ZapoMessage) => Promise<Buffer>
      [key: string]: unknown
   }
   chat?: {
      setChatArchive: (chatJid: string, archived: boolean) => Promise<void>
      setChatMute: (chatJid: string, muted: boolean, muteEndTimestampMs?: number) => Promise<void>
      [key: string]: unknown
   }
   profile: {
      getProfilePicture: (jid: string, type: 'image' | 'preview') => Promise<{ url?: string } | null>
      [key: string]: unknown
   }
   lowlevel: {
      sendNode: (node: unknown) => Promise<unknown>
      [key: string]: unknown
   }
   options: {
      store: {
         session: (sessionId: string) => {
            signal: {
               getRegistrationInfo: () => Promise<unknown>
               [key: string]: unknown
            }
            [key: string]: unknown
         }
         [key: string]: unknown
      }
      debug?: boolean
      [key: string]: unknown
   }
   onWhatsApp: (jid: string) => Promise<Array<{ exists: boolean; jid: string }>>
   updateBlockStatus: (jid: string, action: 'block' | 'unblock') => Promise<unknown>
   reply: (jid: string, text: string, quoted?: ZapoMessage | null, options?: Record<string, unknown>) => Promise<unknown>
   replyButton: (jid: string, buttons: unknown[], quoted: ZapoMessage | null, options?: Record<string, unknown>) => Promise<unknown>
   sendReact: (jid: string, emoji: string, key: ZapoMessageKey) => Promise<unknown>
   sendFile: (jid: string, file: Buffer | string, filename?: string, caption?: string, quoted?: ZapoMessage | null, options?: Record<string, unknown>) => Promise<unknown>
   sendMessageModify: (jid: string, text: string, quoted: ZapoMessage | null, options?: Record<string, unknown>) => Promise<unknown>
   sendMetaMsg: (jid: string, content: unknown, quoted?: ZapoMessage | null, options?: Record<string, unknown>) => Promise<unknown>
   sendSticker: (jid: string, media: Buffer | string, quoted?: ZapoMessage | null, options?: Record<string, unknown>) => Promise<unknown>
   sendStickerPack: (jid: string, pack: unknown, quoted?: ZapoMessage | null) => Promise<unknown>
   sendAlbumMessage: (jid: string, medias: unknown[], quoted?: ZapoMessage | null) => Promise<unknown>
   sendContact: (jid: string, contact: Record<string, unknown>, quoted?: ZapoMessage | null, options?: Record<string, unknown>) => Promise<unknown>
   pollResult?: (jid: string, poll: unknown, quoted?: ZapoMessage | null) => Promise<unknown>
   waUpload: (media: Buffer | string, options: { type: string }) => Promise<Record<string, unknown>>
   getName?: (jid: string) => string | null
   profilePicture?: (jid: string) => Promise<string | Buffer>
   [key: string]: unknown
}

export interface ProxyAdapter {
   init: (models: unknown, structure: unknown, filename?: string, botId?: string | null) => Promise<void>
   backup: (structure: unknown, filename?: string) => Promise<string>
   restore: (structure: unknown, data: string, filename?: string) => Promise<void>
}

export interface SystemAdapter {
   name: string
   proxy: ProxyAdapter
   init: (models: unknown, structure: unknown, filename?: string, botId?: string | null) => Promise<void>
}

export interface StoreInstance {
   config?: (opts: { max: number; debug?: boolean }) => void
   loadMessage?: (jid: string, id: string) => Promise<ZapoMessage | null>
   loadMessages?: (jid: string, count?: number) => Promise<ZapoMessage[]>
   session?: (id: string) => unknown
   [key: string]: unknown
}

export interface ZapoUtilsExtended {
   socmed: (url: string) => boolean
   greeting: () => string
   example: (prefix: string, command: string, args: string) => string
   igFixed: (url: string) => string
   ttFixed?: (url: string) => string
   getFolderSize: (folderPath: string) => Promise<number>
   watchThisFile: (filePath: string, callback: (mod: Record<string, unknown>) => void) => () => void
   hitstat: (cmd: string, who: string, options?: { findJid?: boolean }) => void
   getMemberBySender: (members: Record<string, GroupMemberRecord>, sender: string) => GroupMemberRecord | null
   delay: (ms: number) => Promise<void>
   isUrl: (str: string) => boolean
   fetchAsBuffer: (url: string, options?: Record<string, unknown>) => Promise<Buffer>
   fetchAsJSON: <T = Record<string, unknown>>(url: string, options?: Record<string, unknown>) => Promise<T>
   filename: (ext: string) => string
   jsonFormat: (obj: unknown) => string
   jsonRandom: <T>(arr: T[]) => T
   ucword: (str: string) => string
   texted: (style: 'bold' | 'italic' | 'monospace' | string, text: string) => string
   arrayJoin: <T>(arr: T[][]) => T[]
   removeItem: <T>(arr: T[], item: T) => T[]
   h2k: (num: number) => string
   formatSize: (bytes: number) => Promise<string> | string
   sizeLimit: (size: string, maxMb: number) => { oversize: boolean; [key: string]: unknown }
   generateLink: (text: string) => string[] | null
   getSizeFromUrl: (url: string) => Promise<string>
   random: <T>(arr: T[]) => T
   randomInt: (min: number, max: number) => number
   formatter: (str: string) => string
   formatNumber: (num: number) => string
   getFile: (source: string | Buffer, ext?: string) => Promise<{
      status: boolean
      file: string
      mime: string
      size: string
      msg?: string
      extension?: string
   }>
   safeUnlink: (filePath: string) => Promise<void> | void
   switcher: (value: boolean, onText: string, offText: string) => string
   matcher: (input: string, list: string[]) => Array<{ string: string; accuracy: number }>
   Styles: (text: string) => string
   timeReverse: (ms: number) => string
   toDate: (ms: number) => string
   toTime: (ms: number) => string
   validatePhone: (phone: string) => { valid: boolean; [key: string]: unknown }
   printWarning: (msg: unknown) => void
   printError: (msg: unknown) => void
   generateImageThumbnail: (buffer: Buffer) => Promise<Buffer>
   [key: string]: unknown
}

export interface HandlerContext {
   store: StoreInstance
   m: ZapoMessage
   body: string
   prefix: string
   plugins: Record<string, { run: PluginDefinition | PluginDefinition[] }>
   commands: string[]
   args: string[]
   command: string
   text: string
   prefixes: string[]
   core?: {
      prefix?: string
      command?: string
      [key: string]: unknown
   }
   system: SystemAdapter
   connector: unknown
   [key: string]: unknown
}

export interface PluginContext {
   client: ZapoSocket
   args: string[]
   text: string
   body: string
   isPrefix: string
   prefixes: string[]
   command: string
   groupMetadata: Partial<ZapoGroupMetadata>
   participants: ZapoGroupParticipant[]
   users: UserRecord
   chats: ChatRecord | undefined
   groupSet: GroupRecord
   setting: SettingRecord
   isOwner: boolean
   isAdmin: boolean
   isBotAdmin: boolean
   plugins: Record<string, { run: PluginDefinition | PluginDefinition[] }>
   Config: BotConfig
   blockList: string[]
   ctx: HandlerContext
   store: StoreInstance
   system: SystemAdapter
   connector: unknown
   Utils: ZapoUtilsExtended
   limitter: () => void
}

export interface PluginDefinition {
   usage?: string[] | string
   hidden?: string[] | string
   use?: string
   category?: string
   pluginName?: string
   regex?: RegExp
   async: (m: ZapoMessage, ctx: PluginContext) => Promise<unknown>
   error?: boolean
   owner?: boolean
   group?: boolean
   botAdmin?: boolean
   admin?: boolean
   private?: boolean
   premium?: boolean
   limit?: boolean | number
   restrict?: boolean
   download?: boolean
   game?: boolean
}

export type PluginExport = PluginDefinition | PluginDefinition[]

export type StatusKey =
   | 'invalid'
   | 'wrong'
   | 'fail'
   | 'error'
   | 'errorF'
   | 'premium'
   | 'auth'
   | 'owner'
   | 'group'
   | 'botAdmin'
   | 'admin'
   | 'private'
