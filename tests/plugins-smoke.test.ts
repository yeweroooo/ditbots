import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { Utils } from '@neoxr/zapo'
import type { PluginContext, PluginDefinition, PluginExport, ZapoMessage, ZapoSocket } from '../src/types/bot.js'

async function collectCompiledPlugins(dir: string): Promise<string[]> {
   const entries = await fs.readdir(dir, { withFileTypes: true })
   const results: string[] = []
   for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
         results.push(...(await collectCompiledPlugins(fullPath)))
      } else if (entry.name.endsWith('.js')) {
         results.push(fullPath)
      }
   }
   return results.sort()
}

test('all 111 compiled plugins load cleanly in ESM and export valid run definitions', async () => {
   const pluginsDir = path.resolve('./dist/plugins')
   const files = await collectCompiledPlugins(pluginsDir)
   assert.equal(files.length, 111)

   for (const file of files) {
      const mod = (await import(pathToFileURL(file).href)) as { run?: PluginExport }
      assert.ok(mod.run, `Missing export run in ${file}`)
      const entries = Array.isArray(mod.run) ? mod.run : [mod.run]
      assert.ok(entries.length > 0, `Empty run array in ${file}`)
      for (const entry of entries) {
         assert.equal(typeof entry.async, 'function', `Missing async handler in ${file}`)
      }
   }
})

test('security invariants hold for spr, exec, fetch, and anti_link plugins', async () => {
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

   const replies: string[] = []
   const revokes: unknown[] = []
   const removals: string[][] = []

   const mockSock = {
      reply: async (_jid: string, text: string) => {
         replies.push(text)
      },
      sendReact: async () => undefined,
      groupInviteCode: async () => 'OWNINVITE',
      groupParticipantsUpdate: async (_jid: string, targets: string[]) => {
         removals.push(targets)
      },
      message: {
         get: () => null,
         send: async (_jid: string, content: unknown) => {
            revokes.push(content)
         }
      }
   } as unknown as ZapoSocket

   const mockMsg = {
      id: 'm1',
      chat: '123@g.us',
      sender: '628111111111@s.whatsapp.net',
      isGroup: true,
      fromMe: false,
      mtype: 'conversation',
      body: '',
      key: { remoteJid: '123@g.us', id: 'm1', participant: '628111111111@s.whatsapp.net' },
      reply: async (text: string) => {
         replies.push(text)
      },
      react: async () => undefined,
      download: async () => null
   } as ZapoMessage

   const baseCtx = {
      client: mockSock,
      args: [],
      text: '',
      body: '',
      isPrefix: '.',
      prefixes: ['.'],
      command: '',
      groupMetadata: {},
      participants: [],
      users: {} as PluginContext['users'],
      chats: undefined,
      groupSet: { antilink: false } as PluginContext['groupSet'],
      setting: {} as PluginContext['setting'],
      isOwner: false,
      isAdmin: false,
      isBotAdmin: true,
      plugins: {},
      Config: { max_upload: 50 } as PluginContext['Config'],
      blockList: [],
      ctx: {} as PluginContext['ctx'],
      store: {},
      system: {} as PluginContext['system'],
      connector: {},
      Utils,
      limitter: () => {}
   } satisfies PluginContext

   const sprMod = (await import(pathToFileURL(path.resolve('./dist/plugins/spr.js')).href)) as {
      run: PluginDefinition
   }
   assert.equal(sprMod.run.owner, true)
   await sprMod.run.async(mockMsg, { ...baseCtx, command: 'spr', text: 'hi', isOwner: false })
   assert.equal(replies.length, 1)
   assert.equal(replies[0], globalThis.status.owner)

   const execMod = (await import(pathToFileURL(path.resolve('./dist/plugins/exec.js')).href)) as {
      run: PluginDefinition
   }
   assert.equal(execMod.run.owner, true)
   const beforeExecReplies = replies.length
   await execMod.run.async(mockMsg, { ...baseCtx, body: '=> 1 + 1', isOwner: false })
   assert.equal(replies.length, beforeExecReplies)

   const fetchMod = (await import(pathToFileURL(path.resolve('./dist/plugins/downloader/fetch.js')).href)) as {
      run: PluginDefinition
   }
   await fetchMod.run.async(mockMsg, {
      ...baseCtx,
      args: ['http://127.0.0.1:8080/secret'],
      command: 'fetch'
   })
   assert.ok(replies.some((r) => r.includes('private') || r.includes('loopback') || r.includes('blocked')))

   const antiLinkMod = (await import(
      pathToFileURL(path.resolve('./dist/plugins/_events/protector/anti_link.js')).href
   )) as { run: PluginDefinition }
   await antiLinkMod.run.async(mockMsg, {
      ...baseCtx,
      body: 'https://chat.whatsapp.com/ABC123456789',
      groupSet: { antilink: false } as PluginContext['groupSet'],
      isAdmin: false
   })
   assert.equal(revokes.length, 0)
   assert.equal(removals.length, 0)
})
