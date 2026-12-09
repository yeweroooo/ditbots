import assert from 'node:assert/strict'
import test from 'node:test'
import init from '../src/lib/init.js'
import { models } from '../src/lib/models.js'
import schema from '../src/lib/schema.js'
import type { BotConfig, BotDatabase, DatabaseCollection, ZapoMessage } from '../src/types/bot.js'

function createCollection<T extends { jid: string }>(items: T[] = []): DatabaseCollection<T> {
   const arr = [...items] as DatabaseCollection<T>
   arr.get = (jid: string) => arr.find((item) => item.jid === jid)
   return arr
}

test('Init.getModel returns isolated deep clones', () => {
   const original = { nested: { list: [1, 2] } }
   const copy = init.getModel(original)
   copy.nested.list.push(3)
   assert.deepEqual(original.nested.list, [1, 2])
})

test('Init.execute fills defaults without prototype pollution', () => {
   const target: Record<string, unknown> = { nested: { a: 1 } }
   const malicious = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}},"nested":{"b":2}}'
   ) as Record<string, unknown>

   init.execute(target, { flag: true }, malicious)

   assert.equal(target.flag, true)
   assert.deepEqual(target.nested, { a: 1, b: 2 })
   assert.equal(({} as Record<string, unknown>).polluted, undefined)
   assert.equal(({} as Record<string, unknown>).polluted2, undefined)
})

test('models.setting has no hardcoded foreign owner and uses ditbots branding', () => {
   const setting = models.setting
   assert.deepEqual(setting.owners, [])
   assert.equal(setting.sk_author, '© ditbots')
   assert.ok(setting.msg.includes('ditbots'))
})

test('schema initializes user, group, chat, and setting records accurately', () => {
   globalThis.db = {
      users: createCollection(),
      chats: createCollection(),
      groups: createCollection(),
      instance: [],
      statistic: {},
      sticker: {},
      setting: init.getModel(models.setting)
   } as BotDatabase

   const msg = {
      id: 'm1',
      chat: '12345@g.us',
      sender: '628111111111@s.whatsapp.net',
      pushName: 'Alice',
      isGroup: true,
      mtype: 'conversation',
      key: { remoteJid: '12345@g.us', id: 'm1', participant: '99999@lid' },
      download: async () => null,
      reply: async () => undefined,
      react: async () => undefined
   } as ZapoMessage

   const config = { limit: 15 } as BotConfig
   schema(msg, config)

   const user = globalThis.db.users.get('628111111111@s.whatsapp.net')
   assert.ok(user)
   assert.equal(user.lid, '99999@lid')
   assert.equal(user.limit, 15)
   assert.equal(user.name, 'Alice')

   const group = globalThis.db.groups.get('12345@g.us')
   assert.ok(group)
   assert.equal(group.antilink, false)

   const chat = globalThis.db.chats.get('12345@g.us')
   assert.ok(chat)
   assert.equal(chat.chat, 0)
})
