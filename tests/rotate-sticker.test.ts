import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { Utils } from '@neoxr/zapo'
import {
   createRotateStickerPlugin,
   rotateStickerBuffer
} from '../src/plugins/utilities/rotate-sticker.js'
import type { PluginContext, ZapoMessage, ZapoSocket } from '../src/types/bot.js'

const TEST_STATUS = Object.freeze({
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

let previousStatus: typeof globalThis.status | undefined

beforeEach(() => {
   previousStatus = globalThis.status
   globalThis.status = TEST_STATUS
})

afterEach(() => {
   if (previousStatus === undefined) {
      delete (globalThis as { status?: unknown }).status
   } else {
      globalThis.status = previousStatus
   }
})

test('rotateStickerBuffer flips and flops a real WebP buffer locally with sharp', async () => {
   const { default: sharp } = await import('sharp')
   const topLeftRed = Buffer.from([
      255, 0, 0, 255,   0, 255, 0, 255,
      0, 0, 255, 255,   255, 255, 0, 255
   ])
   const webp = await sharp(topLeftRed, { raw: { width: 2, height: 2, channels: 4 } })
      .webp({ lossless: true })
      .toBuffer()

   const flipped = await rotateStickerBuffer(webp, 'flip')
   const flopped = await rotateStickerBuffer(webp, 'flop')

   assert.equal(flipped.subarray(0, 4).toString('ascii'), 'RIFF')
   assert.equal(flipped.subarray(8, 12).toString('ascii'), 'WEBP')

   const flipPixels = await sharp(flipped).ensureAlpha().raw().toBuffer()
   const flopPixels = await sharp(flopped).ensureAlpha().raw().toBuffer()

   // Flip swaps rows (top-left becomes bottom-left = blue)
   assert.deepEqual([...flipPixels.subarray(0, 4)], [0, 0, 255, 255])
   // Flop swaps columns (top-left becomes top-right = green)
   assert.deepEqual([...flopPixels.subarray(0, 4)], [0, 255, 0, 255])
})

test('rotate-sticker plugin flips and flops sticker buffers without globalThis.Api', async () => {
   const previousApi = globalThis.Api
   delete (globalThis as { Api?: unknown }).Api

   try {
      const { default: sharp } = await import('sharp')
      const sampleWebp = await sharp({
         create: { width: 8, height: 8, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } }
      })
         .webp()
         .toBuffer()

      const replies: string[] = []
      const sentStickers: Buffer[] = []
      let limitCalls = 0

      const sock = {
         reply: async (_jid: string, text: string) => {
            replies.push(text)
         },
         sendReact: async () => undefined,
         sendSticker: async (_jid: string, buf: Buffer) => {
            sentStickers.push(buf)
         },
         message: {
            get: () => ({ mimetype: 'image/webp' })
         }
      } as unknown as ZapoSocket

      const msg = {
         id: 'rs-1',
         chat: '123@s.whatsapp.net',
         sender: '123@s.whatsapp.net',
         isGroup: false,
         fromMe: false,
         mtype: 'stickerMessage',
         body: '.flip',
         key: { remoteJid: '123@s.whatsapp.net', id: 'rs-1' },
         download: async () => sampleWebp,
         reply: async () => undefined,
         react: async () => undefined
      } as ZapoMessage

      const ctx = {
         client: sock,
         args: [],
         text: '',
         body: '.flip',
         isPrefix: '.',
         prefixes: ['.'],
         command: 'flip',
         groupMetadata: {},
         participants: [],
         users: {} as PluginContext['users'],
         chats: undefined,
         groupSet: {} as PluginContext['groupSet'],
         setting: { sk_pack: 'ditbots', sk_author: 'test' } as PluginContext['setting'],
         isOwner: false,
         isAdmin: false,
         isBotAdmin: false,
         plugins: {},
         Config: { max_upload: 50 } as PluginContext['Config'],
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

      const plugin = createRotateStickerPlugin()
      await plugin.async(msg, ctx)
      assert.equal(replies.length, 0)
      assert.equal(sentStickers.length, 1)
      assert.equal(sentStickers[0].subarray(0, 4).toString('ascii'), 'RIFF')
      assert.equal(limitCalls, 1)
   } finally {
      globalThis.Api = previousApi
   }
})
