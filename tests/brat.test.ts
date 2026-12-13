import assert from 'node:assert/strict'
import test from 'node:test'
import { createBratSvg } from '@ghuts/brat'
import { Utils } from '@neoxr/zapo'
import { BRAT_STICKER_SIZE, renderBratPngBuffer, run as bratPlugin } from '../src/plugins/converter/brat.js'
import type { PluginContext, ZapoMessage, ZapoSocket } from '../src/types/bot.js'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function createMockContext(text: string): {
   ctx: PluginContext
   msg: ZapoMessage
   replies: string[]
   stickers: Array<{ media: Buffer | string; options?: Record<string, unknown> }>
   getLimitCalls: () => number
} {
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
      id: 'brat-1',
      chat: '628111111111@s.whatsapp.net',
      sender: '628111111111@s.whatsapp.net',
      isGroup: false,
      fromMe: false,
      mtype: 'conversation',
      body: `.brat ${text}`,
      key: { remoteJid: '628111111111@s.whatsapp.net', id: 'brat-1' },
      download: async () => null,
      reply: async () => undefined,
      react: async () => undefined
   } as ZapoMessage

   const ctx = {
      client: sock,
      args: text ? text.split(/\s+/) : [],
      text,
      body: `.brat ${text}`,
      isPrefix: '.',
      prefixes: ['.'],
      command: 'brat',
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
   } satisfies PluginContext

   return { ctx, msg, replies, stickers, getLimitCalls: () => limitCalls }
}

test('renderBratPngBuffer renders a real PNG buffer locally without REST APIs', async () => {
   const buf = await renderBratPngBuffer('hello ditbots <script>&"\' 🔥')
   assert.ok(Buffer.isBuffer(buf))
   assert.ok(buf.length > 500)
   assert.deepEqual(buf.subarray(0, 8), PNG_SIGNATURE)
})

test('brat plugin sends PNG sticker buffer locally and commits limit', async () => {
   const { ctx, msg, replies, stickers, getLimitCalls } = createMockContext('brat local')
   await bratPlugin.async(msg, ctx)

   assert.equal(replies.length, 0)
   assert.equal(stickers.length, 1)
   assert.ok(Buffer.isBuffer(stickers[0].media))
   assert.deepEqual(stickers[0].media.subarray(0, 8), PNG_SIGNATURE)
   assert.deepEqual(stickers[0].options, {
      packname: 'Sticker by',
      author: '© ditbots'
   })
   assert.equal(getLimitCalls(), 1)
})

test('brat plugin rejects empty and overly long text without spending limit', async () => {
   const emptyCase = createMockContext('   ')
   await bratPlugin.async(emptyCase.msg, emptyCase.ctx)
   assert.equal(emptyCase.replies.length, 1)
   assert.ok(emptyCase.replies[0].includes('.brat'))
   assert.equal(emptyCase.stickers.length, 0)
   assert.equal(emptyCase.getLimitCalls(), 0)

   const longCase = createMockContext('a'.repeat(121))
   await bratPlugin.async(longCase.msg, longCase.ctx)
   assert.equal(longCase.replies.length, 1)
   assert.ok(longCase.replies[0].includes('120'))
   assert.equal(longCase.stickers.length, 0)
   assert.equal(longCase.getLimitCalls(), 0)
})

function meanHorizontalDelta(gray: Buffer, width: number, height: number): number {
   let sum = 0
   let count = 0
   for (let y = 0; y < height; y++) {
      const rowOffset = y * width
      for (let x = 1; x < width; x++) {
         sum += Math.abs(gray[rowOffset + x] - gray[rowOffset + x - 1])
         count++
      }
   }
   return count > 0 ? sum / count : 0
}

test('renderBratPngBuffer applies softer blur + lo-fi quality while keeping ink visible', async () => {
   const { default: sharp } = await import('sharp')

   for (const sampleText of ['brat', 'iya dong beb ini teks agak panjang biar multi baris seperti bratgenerator asli']) {
      const rawSvg = await createBratSvg({ text: sampleText, size: BRAT_STICKER_SIZE, layout: 'full', blur: 0 })
      const crispRaw = await sharp(Buffer.from(rawSvg)).grayscale().raw().toBuffer()
      const lofiPng = await renderBratPngBuffer(sampleText)
      const meta = await sharp(lofiPng).metadata()
      assert.equal(meta.format, 'png')
      assert.equal(meta.width, BRAT_STICKER_SIZE)
      assert.equal(meta.height, BRAT_STICKER_SIZE)

      const lofiGray = await sharp(lofiPng).grayscale().raw().toBuffer()
      const crispDelta = meanHorizontalDelta(crispRaw, BRAT_STICKER_SIZE, BRAT_STICKER_SIZE)
      const lofiDelta = meanHorizontalDelta(lofiGray, BRAT_STICKER_SIZE, BRAT_STICKER_SIZE)
      assert.ok(lofiDelta < crispDelta, `Expected lofiDelta (${lofiDelta}) < crispDelta (${crispDelta})`)

      let darkPixels = 0
      for (let i = 0; i < lofiGray.length; i++) {
         if (lofiGray[i] < 160) darkPixels++
      }
      assert.ok(darkPixels > 100, `Expected visible dark ink pixels (>100), got ${darkPixels}`)
   }
})
