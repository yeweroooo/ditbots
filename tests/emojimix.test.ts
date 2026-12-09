import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import { Utils } from '@neoxr/zapo'
import {
   buildTikoluCandidateUrls,
   clearTikoluEmojiCache,
   EMOJI_KITCHEN_BASE_URL,
   extractEmojisScriptPath,
   parseTikoluEmojisScript,
   scrapeTikoluEmojimix,
   TIKOLU_BASE_URL,
   toEmojiSlug
} from '../src/lib/emojimix.js'
import { run as emojimixPlugin } from '../src/plugins/converter/emojimix.js'
import type { PluginContext, ZapoMessage, ZapoSocket } from '../src/types/bot.js'

const SAMPLE_HTML = `<!doctype html>
<html>
<head>
   <script src="core.js?v=84nh9"></script>
   <script src="emojis.js?v=8l1nc"></script>
</head>
</html>`

const SAMPLE_EMOJIS_JS = `const emojis = [
   [[128014], "20240530", ["animal", "horse"]],
   /* [[128077], "20220823", ["hand", "thumb"]], */
   // [[128078], "20220823", ["thumbsdown"]],
   [[127804], "20201001", ["plant", "flower", "http://ok"]],
   [[9786, 65039], "20201001", ["smile"]],
];
const backgroundEmojis = [["heart"]];`

const FAKE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02])

afterEach(() => {
   clearTikoluEmojiCache()
})

test('extractEmojisScriptPath resolves versioned script on tikolu.net and rejects external hosts', () => {
   assert.equal(
      extractEmojisScriptPath(SAMPLE_HTML),
      'https://tikolu.net/emojimix/emojis.js?v=8l1nc'
   )
   assert.equal(
      extractEmojisScriptPath('<script src="https://evil.example/emojis.js"></script>'),
      'https://tikolu.net/emojimix/emojis.js'
   )
})

test('parseTikoluEmojisScript parses codepoints, trailing commas, and variation selector aliases', () => {
   const index = parseTikoluEmojisScript(SAMPLE_EMOJIS_JS)
   assert.equal(index.get('u1f40e')?.date, '20240530')
   assert.equal(index.get('u1f33c')?.date, '20201001')
   assert.equal(index.get('u263a-ufe0f')?.slug, 'u263a-ufe0f')
   assert.equal(index.get('u263a')?.slug, 'u263a-ufe0f')
   assert.equal(toEmojiSlug(' 🐎 '), 'u1f40e')

   assert.throws(() => parseTikoluEmojisScript('const other = [];'))
})

test('buildTikoluCandidateUrls orders primary and swapped combinations and deduplicates identical pairs', () => {
   const index = parseTikoluEmojisScript(SAMPLE_EMOJIS_JS)
   const horse = index.get('u1f40e')!
   const flower = index.get('u1f33c')!

   assert.deepEqual(buildTikoluCandidateUrls(horse, flower), [
      `${EMOJI_KITCHEN_BASE_URL}20240530/u1f40e/u1f40e_u1f33c.png`,
      `${EMOJI_KITCHEN_BASE_URL}20201001/u1f33c/u1f33c_u1f40e.png`
   ])
   assert.deepEqual(buildTikoluCandidateUrls(horse, horse), [
      `${EMOJI_KITCHEN_BASE_URL}20240530/u1f40e/u1f40e_u1f40e.png`
   ])
})

test('scrapeTikoluEmojimix caches index, falls back to swapped URL, and validates image responses', async () => {
   let pageHits = 0
   let scriptHits = 0

   const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === TIKOLU_BASE_URL) {
         pageHits += 1
         return new Response(SAMPLE_HTML, { status: 200, headers: { 'content-type': 'text/html' } })
      }
      if (url === 'https://tikolu.net/emojimix/emojis.js?v=8l1nc') {
         scriptHits += 1
         return new Response(SAMPLE_EMOJIS_JS, { status: 200, headers: { 'content-type': 'application/javascript' } })
      }
      if (url === `${EMOJI_KITCHEN_BASE_URL}20240530/u1f40e/u1f40e_u1f33c.png`) {
         return new Response(FAKE_PNG, { status: 200, headers: { 'content-type': 'image/png' } })
      }
      if (url === `${EMOJI_KITCHEN_BASE_URL}20201001/u1f33c/u1f33c_u1f40e.png`) {
         return new Response('Not found', { status: 404, headers: { 'content-type': 'text/html' } })
      }
      return new Response('Not found', { status: 404 })
   }

   // Primary URL 404 -> falls back to swapped URL (horse_flower)
   const swappedResult = await scrapeTikoluEmojimix('🌼', '🐎', mockFetch)
   assert.ok(swappedResult)
   assert.equal(swappedResult.url, `${EMOJI_KITCHEN_BASE_URL}20240530/u1f40e/u1f40e_u1f33c.png`)
   assert.deepEqual(swappedResult.buffer, FAKE_PNG)

   // Second call reuses cached index without re-fetching page/script
   const directResult = await scrapeTikoluEmojimix('🐎', '🌼', mockFetch)
   assert.ok(directResult)
   assert.equal(pageHits, 1)
   assert.equal(scriptHits, 1)

   // Unknown emoji pair returns null
   const unknownResult = await scrapeTikoluEmojimix('🚀', '🌼', mockFetch)
   assert.equal(unknownResult, null)
})

test('scrapeTikoluEmojimix rejects non-image content-type responses', async () => {
   const badContentFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === TIKOLU_BASE_URL) return new Response(SAMPLE_HTML, { status: 200 })
      if (url.includes('emojis.js')) return new Response(SAMPLE_EMOJIS_JS, { status: 200 })
      return new Response('<html>oops</html>', { status: 200, headers: { 'content-type': 'text/html' } })
   }

   const result = await scrapeTikoluEmojimix('🐎', '🌼', badContentFetch)
   assert.equal(result, null)
})

test('emojimix plugin works without globalThis.Api using Tikolu scraper', async () => {
   const previousApi = globalThis.Api
   const previousFetch = globalThis.fetch
   delete (globalThis as { Api?: unknown }).Api

   globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === TIKOLU_BASE_URL) return new Response(SAMPLE_HTML, { status: 200 })
      if (url.includes('emojis.js')) return new Response(SAMPLE_EMOJIS_JS, { status: 200 })
      if (url.endsWith('u1f40e_u1f33c.png')) {
         return new Response(FAKE_PNG, { status: 200, headers: { 'content-type': 'image/png' } })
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
      id: 'emo-1',
      chat: '628111111111@s.whatsapp.net',
      sender: '628111111111@s.whatsapp.net',
      isGroup: false,
      fromMe: false,
      mtype: 'conversation',
      body: '.emojimix 🐎+🌼',
      key: { remoteJid: '628111111111@s.whatsapp.net', id: 'emo-1' },
      download: async () => null,
      reply: async () => undefined,
      react: async () => undefined
   } as ZapoMessage

   const makeCtx = (text: string): PluginContext => ({
      client: sock,
      args: [text],
      text,
      body: `.emojimix ${text}`,
      isPrefix: '.',
      prefixes: ['.'],
      command: 'emojimix',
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
      await emojimixPlugin.async(msg, makeCtx('🐎+🌼'))
      assert.equal(replies.length, 0)
      assert.equal(stickers.length, 1)
      assert.deepEqual(stickers[0].media, FAKE_PNG)
      assert.deepEqual(stickers[0].options, {
         packname: 'Sticker by',
         author: '© ditbots',
         categories: ['🐎', '🌼']
      })
      assert.equal(limitCalls, 1)

      await emojimixPlugin.async(msg, makeCtx('🐎'))
      assert.equal(replies.length, 1)
      assert.equal(limitCalls, 1)

      await emojimixPlugin.async(msg, makeCtx('🚀+🌼'))
      assert.equal(replies.length, 2)
      assert.ok(replies[1].includes("can't be mixed"))
      assert.equal(limitCalls, 1)
   } finally {
      globalThis.Api = previousApi
      globalThis.fetch = previousFetch
   }
})
