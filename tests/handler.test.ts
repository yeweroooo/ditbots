import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { Config } from '@neoxr/zapo'
import cron from 'node-cron'
import handleMessage, { disposeHandler, typoSessions } from '../src/handler.js'
import init from '../src/lib/init.js'
import { models } from '../src/lib/models.js'
import type {
   BotDatabase,
   DatabaseCollection,
   HandlerContext,
   PluginDefinition,
   SystemAdapter,
   ZapoMessage,
   ZapoSocket
} from '../src/types/bot.js'

function createCollection<T extends { jid: string }>(items: T[] = []): DatabaseCollection<T> {
   const arr = [...items] as DatabaseCollection<T>
   arr.get = (jid: string) => arr.find((item) => item.jid === jid)
   return arr
}

function setupEnvironment(): { replies: Array<{ jid: string; text: string }>; sock: ZapoSocket } {
   globalThis.status = Object.freeze({
      invalid: 'Invalid url',
      wrong: 'Wrong format.',
      fail: "Can't get metadata",
      error: 'Error occurred',
      errorF: 'Sorry this feature is in error.',
      premium: 'This feature only for premium user.',
      auth: 'No permission.',
      owner: 'This command only for owner.',
      group: 'Group only.',
      botAdmin: 'Bot must be admin.',
      admin: 'Admin only.',
      private: 'Private only.'
   })

   Object.assign(Config, {
      owner: '628999999999',
      owner_name: 'Tester',
      database: 'test',
      limit: 15,
      ram_limit: '900mb',
      max_upload: 50,
      max_upload_free: 25,
      cooldown: 3,
      timer: 180000,
      timeout: 1800000,
      hold_threshold: 2,
      permanent_threshold: 3,
      notify_threshold: 4,
      banned_threshold: 5,
      blocks: ['994'],
      evaluate_chars: ['=>', '>', '$'],
      pairing: { state: false, number: '', code: '' },
      debuging: false
   })

   globalThis.db = {
      users: createCollection(),
      chats: createCollection(),
      groups: createCollection(),
      instance: [],
      statistic: {},
      sticker: {},
      setting: {
         ...init.getModel(models.setting),
         antispam: false,
         online: false,
         multiprefix: true,
         prefix: ['.', '!'],
         onlyprefix: '.',
         owners: []
      }
   } as BotDatabase

   const replies: Array<{ jid: string; text: string }> = []
   const sock = {
      decodeJid: (jid?: string) => jid || '',
      getCredentials: () => ({ meJid: '628000000000@s.whatsapp.net', meLid: '100@lid' }),
      getParticiapantsJid: (parts) => parts,
      getGroupAdmins: (parts) => parts.filter((p) => p.admin).map((p) => p.id),
      groupMetadata: async () => ({
         id: '12000@g.us',
         participants: [
            { id: '628000000000@s.whatsapp.net', admin: 'admin' },
            { id: '628111111111@s.whatsapp.net', admin: null },
            { id: '628999999999@s.whatsapp.net', admin: null }
         ]
      }),
      privacy: { getBlocklist: async () => ({ jids: [] }) },
      message: {
         sendReceipt: async () => undefined,
         send: async () => undefined,
         get: () => null,
         downloadBuffer: async () => Buffer.alloc(0)
      },
      updateBlockStatus: async () => undefined,
      reply: async (jid: string, text: string) => {
         replies.push({ jid, text })
      }
   } as unknown as ZapoSocket

   return { replies, sock }
}

function createMessage(overrides: Partial<ZapoMessage> = {}): ZapoMessage {
   return {
      id: 'msg-1',
      chat: '12000@g.us',
      sender: '628111111111@s.whatsapp.net',
      pushName: 'User',
      isGroup: true,
      fromMe: false,
      mtype: 'conversation',
      body: '.ping',
      key: { remoteJid: '12000@g.us', id: 'msg-1', participant: '200@lid' },
      download: async () => null,
      reply: async () => undefined,
      react: async () => undefined,
      ...overrides
   }
}

function createContext(
   m: ZapoMessage,
   plugins: Record<string, { run: PluginDefinition }>,
   overrides: Partial<HandlerContext> = {}
): HandlerContext {
   return {
      store: {},
      m,
      body: m.body || '',
      prefix: '.',
      plugins,
      commands: ['ping', 'secret', 'disabledcmd'],
      args: [],
      command: 'ping',
      text: '',
      prefixes: ['.', '!'],
      core: { prefix: '.', command: 'ping' },
      system: { name: 'SQLite', proxy: {} as SystemAdapter['proxy'], init: async () => {} },
      connector: {},
      ...overrides
   }
}

after(() => {
   disposeHandler()
})

test('handler enforces owner permission, disabled plugins, and schedules zero cron jobs per message', async () => {
   const { replies, sock } = setupEnvironment()
   globalThis.db.setting.pluginDisable = ['disabledcmd']

   let pingCalls = 0
   let secretCalls = 0
   let disabledCalls = 0

   const plugins: Record<string, { run: PluginDefinition }> = {
      'plugins/ping.ts': {
         run: {
            usage: ['ping'],
            async: async () => {
               pingCalls += 1
            }
         }
      },
      'plugins/secret.ts': {
         run: {
            usage: ['secret'],
            owner: true,
            async: async () => {
               secretCalls += 1
            }
         }
      },
      'plugins/disabledcmd.ts': {
         run: {
            usage: ['disabledcmd'],
            async: async () => {
               disabledCalls += 1
            }
         }
      }
   }

   const origSchedule = cron.schedule
   let scheduleCalls = 0
   ;(cron as { schedule: typeof cron.schedule }).schedule = ((...args: Parameters<typeof cron.schedule>) => {
      scheduleCalls += 1
      return origSchedule(...args)
   }) as typeof cron.schedule

   try {
      await handleMessage(sock, createContext(createMessage(), plugins))
      await new Promise((r) => setTimeout(r, 15))
      assert.equal(pingCalls, 1)
      assert.equal(scheduleCalls, 0)

      await handleMessage(
         sock,
         createContext(
            createMessage({ body: '.secret' }),
            plugins,
            { command: 'secret', core: { prefix: '.', command: 'secret' } }
         )
      )
      assert.equal(secretCalls, 0)
      assert.ok(replies.some((r) => r.text === globalThis.status.owner))

      await handleMessage(
         sock,
         createContext(
            createMessage({ body: '.secret', sender: '628999999999@s.whatsapp.net' }),
            plugins,
            { command: 'secret', core: { prefix: '.', command: 'secret' } }
         )
      )
      await new Promise((r) => setTimeout(r, 15))
      assert.equal(secretCalls, 1)

      await handleMessage(
         sock,
         createContext(
            createMessage({ body: '.disabledcmd' }),
            plugins,
            { command: 'disabledcmd', core: { prefix: '.', command: 'disabledcmd' } }
         )
      )
      assert.equal(disabledCalls, 0)
   } finally {
      ;(cron as { schedule: typeof cron.schedule }).schedule = origSchedule
   }
})

test('handler stores typo suggestion in BoundedTtlMap and dispatches numeric reply', async () => {
   const { replies, sock } = setupEnvironment()
   let pingCalls = 0
   const plugins: Record<string, { run: PluginDefinition }> = {
      'plugins/ping.ts': {
         run: {
            usage: ['ping'],
            async: async () => {
               pingCalls += 1
            }
         }
      }
   }

   await handleMessage(
      sock,
      createContext(createMessage({ body: '.pinf' }), plugins, {
         command: 'pinf',
         core: { prefix: '.', command: 'pinf' }
      })
   )

   assert.equal(typoSessions.has('628111111111@s.whatsapp.net'), true)
   assert.ok(replies.some((r) => r.text.includes('Command not found')))

   await handleMessage(
      sock,
      createContext(createMessage({ body: '1' }), plugins, {
         prefix: '',
         command: '',
         core: { prefix: '', command: '' }
      })
   )
   await new Promise((r) => setTimeout(r, 15))
   assert.equal(pingCalls, 1)
   assert.equal(typoSessions.has('628111111111@s.whatsapp.net'), false)
})

test('handler clears AFK member state when AFK user sends a group message', async () => {
   const { replies, sock } = setupEnvironment()
   const plugins: Record<string, { run: PluginDefinition }> = {}

   const msg = createMessage({ body: 'hello back' })
   await handleMessage(sock, createContext(msg, plugins, { prefix: '', command: '' }))

   const group = globalThis.db.groups.get('12000@g.us')
   assert.ok(group)
   const member = group.member[msg.sender]
   assert.ok(member)
   member.afk = Date.now() - 5000
   member.afkReason = 'lunch'

   await handleMessage(sock, createContext(msg, plugins, { prefix: '', command: '' }))
   await new Promise((r) => setTimeout(r, 15))

   assert.ok(replies.some((r) => r.text.includes('back online')))
   assert.equal(member.afk, -1)
   assert.equal(member.afkReason, '')
})
