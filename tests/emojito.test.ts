import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import { Utils } from '@neoxr/zapo'
import {
   buildNotoWebpUrl,
   clearNotoAnimationCache,
   isWebpBuffer,
   NOTO_ANIMATION_API_URL,
   NOTO_ASSET_BASE_URL,
   parseNotoAnimationApi,
   scrapeNotoEmojiAnimation,
   toNotoCodepointKey
} from '../src/lib/emojito.js'
import { run as emojitoPlugin } from '../src/plugins/converter/emojito.js'
import type { PluginContext, ZapoMessage, ZapoSocket } from '../src/types/bot.js'

const SAMPLE_API_PAYLOAD = {
   icons: [
      { codepoint: '1f633', name: 'emoji_u1f633', categories: ['Smileys'], tags: [':flushed:'] },
      { codepoint: '2764_fe0f', name: 'emoji_u2764_fe0f', categories: ['Smileys'], tags: [':heart:'] },
      { codepoint: '../evil', name: 'bad' },
      { codepoint: 'bad/path', name: 'bad2' }
   ]
}

const FAKE_WEBP = Buffer.concat([
   Buffer.from('RIFF'),
   Buffer.from([0x10, 0x00, 0x00, 0x00]),
   Buffer.from('WEBP'),
   Buffer.from('VP8XANIM')
])

afterEach(() => {
   clearNotoAnimationCache()
})

test('toNotoCodepointKey and buildNotoWebpUrl format and validate codepoints cleanly', () => {
   assert.equal(toNotoCodepointKey(' 😳 '), '1f633')
   assert.equal(toNotoCodepointKey('❤️'), '2764_fe0f')
   assert.equal(toNotoCodepointKey('   '), '')
   assert.equal(buildNotoWebpUrl('1f633'), `${NOTO_ASSET_BASE_URL}1f633/512.webp`)
   assert.throws(() => buildNotoWebpUrl('../etc/passwd'))
})

test('parseNotoAnimationApi filters unsafe codepoints and registers fe0f aliases', () => {
   const index = parseNotoAnimationApi(SAMPLE_API_PAYLOAD)
   assert.equal(index.get('1f633')?.codepoint, '1f633')
   assert.equal(index.get('2764_fe0f')?.codepoint, '2764_fe0f')
   assert.equal(index.get('2764')?.codepoint, '2764_fe0f')
   assert.equal(index.has('../evil'), false)
   assert.equal(index.has('bad/path'), false)

   assert.throws(() => parseNotoAnimationApi({ icons: [] }))
   assert.throws(() => parseNotoAnimationApi(null))
})

test('isWebpBuffer checks RIFF/WEBP magic bytes', () => {
   assert.equal(isWebpBuffer(FAKE_WEBP), true)
   assert.equal(isWebpBuffer(Buffer.from('PNG_NOT_WEBP')), false)
   assert.equal(isWebpBuffer(Buffer.from('RIFF')), false)
})

test('scrapeNotoEmojiAnimation caches index, supports fe0f alias, and validates WebP response', async () => {
   let apiHits = 0
   const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === NOTO_ANIMATION_API_URL) {
         apiHits += 1
         return new Response(JSON.stringify(SAMPLE_API_PAYLOAD), {
            status: 200,
            headers: { 'content-type': 'application/json' }
         })
      }
      if (url === `${NOTO_ASSET_BASE_URL}1f633/512.webp` || url === `${NOTO_ASSET_BASE_URL}2764_fe0f/512.webp`) {
         return new Response(FAKE_WEBP, {
            status: 200,
            headers: { 'content-type': 'image/webp' }
         })
      }
      return new Response('Not found', { status: 404 })
   }

   const flushed = await scrapeNotoEmojiAnimation('😳', mockFetch)
   assert.ok(flushed)
   assert.equal(flushed.codepoint, '1f633')
   assert.deepEqual(flushed.buffer, FAKE_WEBP)

   // Stripped heart ❤ resolves to 2764_fe0f using cached index
   const heart = await scrapeNotoEmojiAnimation('❤', mockFetch)
   assert.ok(heart)
   assert.equal(heart.codepoint, '2764_fe0f')
   assert.equal(apiHits, 1)

   const missing = await scrapeNotoEmojiAnimation('🪑', mockFetch)
   assert.equal(missing, null)
})

test('scrapeNotoEmojiAnimation rejects non-WebP asset payloads', async () => {
   const badFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === NOTO_ANIMATION_API_URL) {
         return new Response(JSON.stringify(SAMPLE_API_PAYLOAD), { status: 200 })
      }
      return new Response('<html>not webp</html>', { status: 200, headers: { 'content-type': 'text/html' } })
   }

   const result = await scrapeNotoEmojiAnimation('😳', badFetch)
   assert.equal(result, null)
})

test('emojito plugin sends WebP sticker buffer without globalThis.Api', async () => {
   const previousApi = globalThis.Api
   const previousFetch = globalThis.fetch
   delete (globalThis as { Api?: unknown }).Api

   globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === NOTO_ANIMATION_API_URL) {
         return new Response(JSON.stringify(SAMPLE_API_PAYLOAD), { status: 200 })
      }
      if (url === `${NOTO_ASSET_BASE_URL}1f633/512.webp`) {
         return new Response(FAKE_WEBP, { status: 200, headers: { 'content-type': 'image/webp' } })
      }
      return new Response('', { status: 404 })
   }) as typeof fetch

   const replies: string[] = []
   const stickers: Array<{ media: Buffer | string; options?: Record<string, unknown> }> = []
   let limitCalls = 0

   const sock = {
      reply: async (_jid: string, message: string) => {
         replies.push(message)
      },
      sendReact: async () => undefined,
      sendSticker: async (
         _jid: string,
         media: Buffer | string,
         _quoted?: ZapoMessage | null,
         options?: Record<string, unknown>
      ) => {
         stickers.push({ media, options })
      }
   } as unknown as ZapoSocket

   const msg = {
      id: 'emojito-1',
      chat: '628111111111@s.whatsapp.net',
      sender: '628111111111@s.whatsapp.net',
      isGroup: false,
      fromMe: false,
      mtype: 'conversation',
      body: '.emojito 😳',
      key: { remoteJid: '628111111111@s.whatsapp.net', id: 'emojito-1' },
      download: async () => null,
      reply: async () => undefined,
      react: async () => undefined
   } as ZapoMessage

   const makeCtx = (args: string[]): PluginContext => ({
      client: sock,
      args,
      text: args.join(' '),
      body: `.emojito ${args.join(' ')}`,
      isPrefix: '.',
      prefixes: ['.'],
      command: 'emojito',
      groupMetadata: {},
      participants: [],
      users: {} as PluginContext['users'],
      chats: undefined,
      groupSet: {} as PluginContext['groupSet'],
      setting: {
         sk_pack: 'Sticker by',
         sk_author: '© ditbots'
      } as PluginContext['setting'],
      isOwner: false,
      isAdmin: false,
      isBotAdmin: false,
      plugins: {},
      Config: {} as PluginContext['Config'],
      blockList: [],
      ctx: {} as PluginContext['ctx'],
      store: {},
      system: {} as PluginContext['system'],
      connector: {},
      Utils,
      limitter: () => {
         limitCalls += 1
      }
   })

   try {
      await emojitoPlugin.async(msg, makeCtx(['😳']))
      assert.equal(replies.length, 0)
      assert.equal(stickers.length, 1)
      assert.deepEqual(stickers[0].media, FAKE_WEBP)
      assert.deepEqual(stickers[0].options, {
         packname: 'Sticker by',
         author: '© ditbots',
         categories: ['😳']
      })
      assert.equal(limitCalls, 1)

      await emojitoPlugin.async(msg, makeCtx([]))
      assert.equal(replies.length, 1)
      assert.ok(replies[0].includes('.emojito'))
      assert.equal(limitCalls, 1)

      await emojitoPlugin.async(msg, makeCtx(['🪑']))
      assert.equal(replies.length, 2)
      assert.ok(replies[1].includes('not found'))
      assert.equal(limitCalls, 1)
   } finally {
      globalThis.Api = previousApi
      globalThis.fetch = previousFetch
   }
})
