import type {
   ChatRecord,
   GroupMemberRecord,
   GroupRecord,
   SettingRecord,
   UserRecord
} from '../types/bot.js'
import { createDefaultRpgUser, createDefaultRpgWorld } from './rpg/economy.js'
import type { RpgWorldState } from './rpg/types.js'

export interface DatabaseStructure {
   users: UserRecord[]
   chats: ChatRecord[]
   groups: GroupRecord[]
   instance: Record<string, unknown>[]
   statistic: Record<string, unknown>
   sticker: Record<string, Record<string, unknown>>
   setting: SettingRecord
   rpg: RpgWorldState
}

export const models = {
   get users(): Pick<
      UserRecord,
      | 'lid'
      | 'afk'
      | 'afkReason'
      | 'afkObj'
      | 'banned'
      | 'ban_temporary'
      | 'ban_times'
      | 'premium'
      | 'expired'
      | 'lastseen'
      | 'hit'
      | 'warning'
      | 'lastnotified'
      | 'rpg'
   > {
      return {
         lid: null,
         afk: -1,
         afkReason: '',
         afkObj: {},
         banned: false,
         ban_temporary: 0,
         ban_times: 0,
         premium: false,
         expired: 0,
         lastseen: 0,
         hit: 0,
         warning: 0,
         lastnotified: 0,
         rpg: createDefaultRpgUser()
      }
   },
   get groups(): Pick<
      GroupRecord,
      | 'autosticker'
      | 'activity'
      | 'antidelete'
      | 'antilink'
      | 'antivirtex'
      | 'antitagsw'
      | 'actinfo'
      | 'norejoin'
      | 'filter'
      | 'left'
      | 'localonly'
      | 'mute'
      | 'member'
      | 'text_left'
      | 'text_welcome'
      | 'welcome'
      | 'expired'
      | 'stay'
      | 'lastnotified'
   > {
      return {
         autosticker: false,
         activity: 0,
         antidelete: false,
         antilink: false,
         antivirtex: false,
         antitagsw: false,
         actinfo: false,
         norejoin: false,
         filter: false,
         left: false,
         localonly: false,
         mute: false,
         member: {},
         text_left: '',
         text_welcome: '',
         welcome: false,
         expired: 0,
         stay: false,
         lastnotified: 0
      }
   },
   get chats(): Pick<ChatRecord, 'chat' | 'lastchat' | 'lastseen'> {
      return {
         chat: 0,
         lastchat: 0,
         lastseen: 0
      }
   },
   get setting(): SettingRecord {
      return {
         autobackup: false,
         autodownload: true,
         antispam: true,
         debug: false,
         notifier: false,
         error: [],
         hidden: [],
         pluginDisable: [],
         receiver: [],
         groupmode: false,
         sk_pack: 'Sticker by',
         sk_author: '© ditbots',
         self: false,
         noprefix: false,
         multiprefix: true,
         prefix: ['.', '#', '!', '/'],
         toxic: [
            'ajg', 'ajig', 'anjas', 'anjg', 'anjim', 'anjing', 'anjrot', 'anying',
            'asw', 'autis', 'babi', 'bacod', 'bacot', 'bagong', 'bajingan', 'bangsad',
            'bangsat', 'bastard', 'bego', 'bgsd', 'biadab', 'biadap', 'bitch', 'bngst',
            'bodoh', 'bokep', 'cocote', 'coli', 'colmek', 'comli', 'dajjal', 'dancok',
            'dongo', 'fuck', 'gelay', 'goblog', 'goblok', 'guoblog', 'guoblok',
            'henceut', 'idiot', 'itil', 'jamet', 'jancok', 'jembut', 'jingan', 'kafir',
            'kanjut', 'kanyut', 'keparat', 'kntl', 'kontol', 'loli', 'lont', 'lonte',
            'meki', 'memek', 'ngentod', 'ngentot', 'ngewe', 'ngocok', 'ngtd', 'njeng',
            'njing', 'njinx', 'oppai', 'pantek', 'peler', 'pepek', 'pilat', 'pler',
            'pornhub', 'pucek', 'puki', 'pukimak', 'redhub', 'sange', 'setan', 'silit',
            'telaso', 'tempek', 'tete', 'titit', 'toket', 'tolol', 'tomlol', 'tytyd',
            'xnxx'
         ],
         online: true,
         onlyprefix: '+',
         owners: [],
         lastReset: Date.now(),
         msg: 'Hi +tag 🪸\nI am an automated WhatsApp Bot (*ditbots*) built on ZapoJS.\n\n◦ *Module* : +module\n◦ *Database* : +db\n◦ *Library* : ZapoJS +version\n\nIf you find an error or want to upgrade your plan, please contact the owner.',
         style: 2,
         cover: 'https://i.pinimg.com/736x/c7/2c/b0/c72cb05eb27c7d52e9cfa0cea059b1c8.jpg',
         icon: null,
         link: 'https://github.com/yeweroooo/ditbots'
      }
   },
   get member(): GroupMemberRecord {
      return {
         lid: null,
         afk: -1,
         afkReason: '',
         afkObj: {},
         chat: 0,
         lastseen: new Date(),
         warning: 0,
         left: false,
         joined_at: new Date()
      }
   },
   get rpg(): RpgWorldState {
      return createDefaultRpgWorld()
   },
   get structure(): DatabaseStructure {
      return {
         users: [],
         chats: [],
         groups: [],
         instance: [],
         statistic: {},
         sticker: {},
         setting: this.setting,
         rpg: this.rpg
      }
   }
}
