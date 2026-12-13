import assert from 'node:assert/strict'
import test from 'node:test'
import { AutoArchiveManager, isArchivableChatJid, MUTE_FOREVER_TIMESTAMP_MS } from '../src/lib/auto-archive.js'
import type { ZapoSocket } from '../src/types/bot.js'

test('isArchivableChatJid filters personal/group JIDs and excludes broadcasts/newsletters', () => {
   assert.equal(isArchivableChatJid('628111111111@s.whatsapp.net'), true)
   assert.equal(isArchivableChatJid('245659730997464@lid'), true)
   assert.equal(isArchivableChatJid('120363418787692501@g.us'), true)
   assert.equal(isArchivableChatJid('status@broadcast'), false)
   assert.equal(isArchivableChatJid('12345@broadcast'), false)
   assert.equal(isArchivableChatJid('120363000000@newsletter'), false)
   assert.equal(isArchivableChatJid(''), false)
   assert.equal(isArchivableChatJid(null), false)
})

test('AutoArchiveManager archives and mutes once per TTL, enforces queue cap, and handles failures cleanly', async () => {
   const calls: Array<{ op: 'archive' | 'mute'; jid: string; arg: boolean; until?: number }> = []
   const mockSock = {
      chat: {
         setChatArchive: async (jid: string, archived: boolean) => {
            calls.push({ op: 'archive', jid, arg: archived })
         },
         setChatMute: async (jid: string, muted: boolean, muteEndTimestampMs?: number) => {
            calls.push({ op: 'mute', jid, arg: muted, until: muteEndTimestampMs })
         }
      }
   } as unknown as ZapoSocket

   const manager = new AutoArchiveManager(() => mockSock, {
      ttlMs: 60_000,
      retryBackoffMs: 60_000,
      maxQueueSize: 1,
      delayMs: 0
   })

   assert.equal(manager.schedule('status@broadcast'), false)
   // First chat begins processing in-flight immediately while awaiting setChatArchive
   assert.equal(manager.schedule('628111111111@s.whatsapp.net'), true)
   // Same JID is deduplicated while still in-flight
   assert.equal(manager.schedule('628111111111@s.whatsapp.net'), false)
   // Second distinct chat fills the pending queue (maxQueueSize = 1)
   assert.equal(manager.schedule('120363418787692501@g.us'), true)
   // Third chat exceeds maxQueueSize while first is in-flight and second is queued
   assert.equal(manager.schedule('overflow@s.whatsapp.net'), false)

   await manager.flush()

   assert.deepEqual(calls, [
      { op: 'archive', jid: '628111111111@s.whatsapp.net', arg: true },
      { op: 'mute', jid: '628111111111@s.whatsapp.net', arg: true, until: MUTE_FOREVER_TIMESTAMP_MS },
      { op: 'archive', jid: '120363418787692501@g.us', arg: true },
      { op: 'mute', jid: '120363418787692501@g.us', arg: true, until: MUTE_FOREVER_TIMESTAMP_MS }
   ])
   assert.equal(manager.schedule('628111111111@s.whatsapp.net'), false)
   manager.dispose()

   let attempts = 0
   const failingSock = {
      chat: {
         setChatArchive: async () => {
            attempts += 1
            throw new Error('app-state temporarily unavailable')
         }
      }
   } as unknown as ZapoSocket

   const failingManager = new AutoArchiveManager(() => failingSock, {
      retryBackoffMs: 60_000,
      delayMs: 0
   })
   assert.equal(failingManager.schedule('245659730997464@lid'), true)
   await failingManager.flush()
   assert.equal(attempts, 1)
   assert.equal(failingManager.schedule('245659730997464@lid'), false)
   failingManager.dispose()
   assert.equal(failingManager.schedule('afterdispose@lid'), false)
})
