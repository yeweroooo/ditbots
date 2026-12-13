import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { Utils } from '@neoxr/zapo'
import { models } from '../src/lib/models.js'
import { createSceneryFetcher, isAllowedSceneryImageUrl, SCENERY_HEIGHT, SCENERY_WIDTH } from '../src/lib/scenery.js'
import { createMenuPlugin } from '../src/plugins/menu.js'
import type { PluginContext, ZapoMessage, ZapoSocket } from '../src/types/bot.js'

async function makeSamplePng(r: number, g: number, b: number, width = 800, height = 800): Promise<Buffer> {
   return sharp({
      create: { width, height, channels: 3, background: { r, g, b } }
   })
      .png()
      .toBuffer()
}

test('isAllowedSceneryImageUrl permits Wallhaven/Bing HTTPS hosts and rejects unsafe URLs', () => {
   assert.equal(isAllowedSceneryImageUrl('https://w.wallhaven.cc/full/95/wallhaven-956wkk.jpg'), true)
   assert.equal(isAllowedSceneryImageUrl('https://th.wallhaven.cc/lg/95/956wkk.jpg'), true)
   assert.equal(isAllowedSceneryImageUrl('https://www.bing.com/th?id=OHR.Test_1920x1080.jpg'), true)
   assert.equal(isAllowedSceneryImageUrl('http://w.wallhaven.cc/full/95/test.jpg'), false)
   assert.equal(isAllowedSceneryImageUrl('https://user:pass@w.wallhaven.cc/test.jpg'), false)
   assert.equal(isAllowedSceneryImageUrl('https://127.0.0.1/test.jpg'), false)
   assert.equal(isAllowedSceneryImageUrl('https://evil.example/test.jpg'), false)
})

test('createSceneryFetcher pools Wallhaven 16:9 images without consecutive repeats and outputs 1280x720 JPEG', async () => {
   const imgA = await makeSamplePng(20, 120, 220, 600, 900)
   const imgB = await makeSamplePng(220, 90, 20, 1600, 900)
   const fetchedImages: string[] = []
   let seq = 0

   const fetchScenery = createSceneryFetcher({
      randomFn: () => {
         seq = (seq + 0.37) % 1
         return seq
      },
      fetchFn: async (input) => {
         const url = String(input)
         if (url.startsWith('https://wallhaven.cc/api/v1/search')) {
            return new Response(
               JSON.stringify({
                  data: [
                     { path: 'https://w.wallhaven.cc/full/aa/wallhaven-aaaaaa.jpg' },
                     { path: 'https://w.wallhaven.cc/full/bb/wallhaven-bbbbbb.png' },
                     { path: 'https://evil.example/ignored.jpg' }
                  ]
               }),
               { status: 200, headers: { 'content-type': 'application/json' } }
            )
         }
         fetchedImages.push(url)
         const payload = url.includes('aaaaaa') ? imgA : imgB
         return new Response(new Uint8Array(payload), {
            status: 200,
            headers: { 'content-type': url.endsWith('.png') ? 'image/png' : 'image/jpeg' }
         })
      }
   })

   const first = await fetchScenery()
   const second = await fetchScenery()
   assert.ok(first && second)
   assert.equal(fetchedImages.length, 2)
   assert.notEqual(fetchedImages[0], fetchedImages[1])

   const meta1 = await sharp(first).metadata()
   const meta2 = await sharp(second).metadata()
   assert.equal(meta1.format, 'jpeg')
   assert.equal(meta1.width, SCENERY_WIDTH)
   assert.equal(meta1.height, SCENERY_HEIGHT)
   assert.equal(meta2.format, 'jpeg')
   assert.equal(meta2.width, SCENERY_WIDTH)
   assert.equal(meta2.height, SCENERY_HEIGHT)
})

test('createSceneryFetcher falls back to Bing Daily and returns null when all sources fail', async () => {
   const bingPng = await makeSamplePng(40, 180, 90, 1920, 1080)
   const fallbackFetcher = createSceneryFetcher({
      fetchFn: async (input) => {
         const url = String(input)
         if (url.includes('wallhaven.cc')) return new Response('unavailable', { status: 503 })
         if (url.includes('HPImageArchive.aspx')) {
            return new Response(
               JSON.stringify({
                  images: [{ url: '/th?id=OHR.Fallback_1920x1080.jpg' }]
               }),
               { status: 200, headers: { 'content-type': 'application/json' } }
            )
         }
         return new Response(new Uint8Array(bingPng), {
            status: 200,
            headers: { 'content-type': 'image/jpeg' }
         })
      }
   })

   const bingImg = await fallbackFetcher()
   assert.ok(bingImg)
   const meta = await sharp(bingImg).metadata()
   assert.equal(meta.width, 1280)
   assert.equal(meta.height, 720)

   const offlineFetcher = createSceneryFetcher({
      fetchFn: async () => new Response('down', { status: 503 })
   })
   assert.equal(await offlineFetcher(), null)
})

test('menu plugin uses dynamic 16:9 thumbnail on .menu, skips fetch on submenus, and falls back to setting.cover', async () => {
   globalThis.header = 'ditbots'
   globalThis.footer = 'footer'
   const fakeThumb = Buffer.from('fake-16x9-jpeg')
   let fetchCount = 0

   const sentModifies: Array<Record<string, unknown>> = []
   const replies: string[] = []

   const makeCtx = (text = ''): { msg: ZapoMessage; ctx: PluginContext } => {
      const msg = {
         id: 'm1',
         chat: '123@s.whatsapp.net',
         sender: '628111@s.whatsapp.net',
         pushName: 'Adit',
         reply: async (body: string) => {
            replies.push(body)
         }
      } as unknown as ZapoMessage
      const ctx = {
         client: {
            sendMessageModify: async (_jid: string, _text: string, _q: unknown, opts: Record<string, unknown>) => {
               sentModifies.push(opts)
            },
            replyButton: async () => undefined,
            reply: async () => undefined
         } as unknown as ZapoSocket,
         text,
         isPrefix: '.',
         command: 'menu',
         setting: { ...models.setting, style: 1, cover: 'https://fallback.example/cover.jpg' },
         system: { name: 'PostgreSQL' },
         plugins: {
            rpg: { run: { usage: ['rpg'], category: 'rpg', async: async () => undefined } }
         },
         Config: { database: 'data' },
         Utils
      } as unknown as PluginContext
      return { msg, ctx }
   }

   const dynamicMenu = createMenuPlugin({
      fetchThumbnail: async () => {
         fetchCount += 1
         return fakeThumb
      }
   })

   const sub = makeCtx('rpg')
   await dynamicMenu.async(sub.msg, sub.ctx)
   assert.equal(fetchCount, 0)
   assert.equal(replies.length, 1)

   const main = makeCtx('')
   await dynamicMenu.async(main.msg, main.ctx)
   assert.equal(fetchCount, 1)
   assert.equal(sentModifies[0].thumbnail, fakeThumb)
   assert.equal(sentModifies[0].ratio, 'landscape')

   const fallbackMenu = createMenuPlugin({
      fetchThumbnail: async () => null
   })
   const fb = makeCtx('')
   await fallbackMenu.async(fb.msg, fb.ctx)
   assert.equal(sentModifies[1].thumbnail, 'https://fallback.example/cover.jpg')
})
