import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { Utils } from '@neoxr/zapo'
import {
   fetchMirrorInstagramStory,
   fetchMirrorMediafire,
   fetchMirrorOcr,
   fetchMirrorRemoveBg,
   fetchMirrorUpscale,
   normalizeTmpfilesDownloadUrl,
   shortenPublicUrl,
   uploadTempImage
} from '../src/lib/mirrors.js'
import { createAutoDlIgsPlugin } from '../src/plugins/_events/downloader/autodl_igs.js'
import { createAutoDlMediafirePlugin } from '../src/plugins/_events/downloader/autodl_mediafire.js'
import { createSmemePlugin } from '../src/plugins/converter/smeme.js'
import { createIgsPlugin, isInstagramStoryUrl } from '../src/plugins/downloader/igs.js'
import { createMediafirePlugin, isMediafireUrl } from '../src/plugins/downloader/mediafire.js'
import { createNobgPlugin } from '../src/plugins/utilities/nobg.js'
import { createOcrPlugin } from '../src/plugins/utilities/ocr.js'
import { createReminiPlugin } from '../src/plugins/utilities/remini.js'
import type { PluginContext, ZapoMessage, ZapoSocket } from '../src/types/bot.js'

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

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
   if (previousStatus === undefined) delete (globalThis as { status?: unknown }).status
   else globalThis.status = previousStatus
})

function jsonResponse(body: unknown, status = 200): Response {
   return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' }
   })
}

function makePluginContext(overrides: Partial<PluginContext> = {}, downloadBuffer: Buffer | null = PNG_HEADER) {
   const replies: string[] = []
   const files: Array<{ url: unknown; filename?: string; caption?: string }> = []
   const albums: unknown[] = []
   const stickers: Array<{ media: unknown }> = []
   let limits = 0

   const sock = {
      reply: async (_jid: string, text: string) => {
         replies.push(text)
      },
      sendReact: async () => undefined,
      sendFile: async (_jid: string, url: unknown, filename?: string, caption?: string) => {
         files.push({ url, filename, caption })
      },
      sendAlbumMessage: async (_jid: string, items: unknown[]) => {
         albums.push(items)
      },
      sendSticker: async (_jid: string, media: unknown) => {
         stickers.push({ media })
      },
      message: {
         get: () => ({ mimetype: 'image/png' })
      }
   } as unknown as ZapoSocket

   const msg = {
      id: 'm-1',
      chat: '123@s.whatsapp.net',
      sender: '123@s.whatsapp.net',
      isGroup: false,
      fromMe: false,
      mtype: 'conversation',
      body: '',
      key: { remoteJid: '123@s.whatsapp.net', id: 'm-1' },
      download: async () => downloadBuffer,
      reply: async () => undefined,
      react: async () => undefined
   } as ZapoMessage

   const ctx: PluginContext = {
      client: sock,
      args: [],
      text: '',
      body: '',
      isPrefix: '.',
      prefixes: ['.'],
      command: 'test',
      groupMetadata: {},
      participants: [],
      users: { premium: true } as PluginContext['users'],
      chats: undefined,
      groupSet: {} as PluginContext['groupSet'],
      setting: { sk_pack: 'ditbots', sk_author: 'test' } as PluginContext['setting'],
      isOwner: false,
      isAdmin: false,
      isBotAdmin: false,
      plugins: {},
      Config: { max_upload: 150, max_upload_free: 50 } as PluginContext['Config'],
      blockList: [],
      ctx: {} as PluginContext['ctx'],
      store: {},
      system: {} as PluginContext['system'],
      connector: {},
      Utils,
      limitter: () => {
         limits += 1
      },
      ...overrides
   }

   return { ctx, msg, replies, files, albums, stickers, getLimits: () => limits }
}

test('uploadTempImage tries catbox primary and falls back to tmpfiles /dl/ rewrite', async () => {
   assert.equal(
      normalizeTmpfilesDownloadUrl('https://tmpfiles.org/12345/pic.png'),
      'https://tmpfiles.org/dl/12345/pic.png'
   )
   assert.equal(
      normalizeTmpfilesDownloadUrl('https://tmpfiles.org/dl/12345/pic.png'),
      'https://tmpfiles.org/dl/12345/pic.png'
   )

   const catboxOk = await uploadTempImage(PNG_HEADER, {
      fetchFn: async (input) => {
         assert.ok(String(input).includes('catbox.moe'))
         return new Response('https://files.catbox.moe/abc.png', { status: 200 })
      }
   })
   assert.equal(catboxOk, 'https://files.catbox.moe/abc.png')

   const tmpFallback = await uploadTempImage(PNG_HEADER, {
      fetchFn: async (input) => {
         if (String(input).includes('catbox.moe')) return new Response('err', { status: 503 })
         return jsonResponse({ status: 'success', data: { url: 'https://tmpfiles.org/99/img.png' } })
      }
   })
   assert.equal(tmpFallback, 'https://tmpfiles.org/dl/99/img.png')
})

test('shortenPublicUrl uses tinyurl and gracefully falls back on failure', async () => {
   const ok = await shortenPublicUrl('https://example.com/long', {
      fetchFn: async () => new Response('https://tinyurl.com/demo123', { status: 200 })
   })
   assert.equal(ok, 'https://tinyurl.com/demo123')

   const fallback = await shortenPublicUrl('https://example.com/long', {
      fetchFn: async () => {
         throw new Error('offline')
      }
   })
   assert.equal(fallback, 'https://example.com/long')
})

test('fetchMirrorMediafire uses InfApis primary and falls back to David Cyril', async () => {
   const primary = await fetchMirrorMediafire('https://www.mediafire.com/file/id/App.apk/file', {
      fetchFn: async (input) => {
         assert.ok(String(input).includes('infapis.my.id'))
         return jsonResponse({
            status: true,
            result: {
               file_name: 'App.apk',
               file_size: '12MB',
               file_type: 'APK',
               download_url: 'https://download.mediafire.com/App.apk'
            }
         })
      }
   })
   assert.deepEqual(primary, {
      title: 'App.apk',
      size: '12MB',
      extension: 'apk',
      mime: 'APK',
      url: 'https://download.mediafire.com/App.apk'
   })

   const fallback = await fetchMirrorMediafire('https://www.mediafire.com/file/id/Archive/file', {
      fetchFn: async (input) => {
         if (String(input).includes('infapis.my.id')) return jsonResponse({ status: false }, 500)
         return jsonResponse({
            fileName: 'Archive',
            mimeType: 'application/zip',
            size: '5MB',
            downloadLink: 'https://download.mediafire.com/Archive.zip'
         })
      }
   })
   assert.deepEqual(fallback, {
      title: 'Archive.zip',
      size: '5MB',
      extension: 'zip',
      mime: 'application/zip',
      url: 'https://download.mediafire.com/Archive.zip'
   })
})

test('fetchMirrorRemoveBg, fetchMirrorUpscale, fetchMirrorOcr, and fetchMirrorInstagramStory parse mirror payloads and fallbacks', async () => {
   const nobg = await fetchMirrorRemoveBg('https://cdn.test/in.png', {
      fetchFn: async (input) => {
         if (String(input).includes('lynxapis.my.id')) return new Response('bad', { status: 500 })
         return new Response(PNG_HEADER, { status: 200, headers: { 'content-type': 'image/png' } })
      }
   })
   assert.deepEqual(nobg, PNG_HEADER)

   const nonImage = await fetchMirrorRemoveBg('https://cdn.test/in.png', {
      fetchFn: async () => new Response('{"error":"not image"}', { status: 200, headers: { 'content-type': 'application/json' } })
   })
   assert.equal(nonImage, null)

   const upscaleFallback = await fetchMirrorUpscale('https://cdn.test/in.png', {
      fetchFn: async (input) => {
         if (String(input).includes('/enhancer')) return jsonResponse({ status: false }, 500)
         return jsonResponse({
            status: true,
            result: { download_url: 'https://image-upscaling.net/out.webp' }
         })
      }
   })
   assert.equal(upscaleFallback, 'https://image-upscaling.net/out.webp')

   const ocrText = await fetchMirrorOcr(PNG_HEADER, {
      fetchFn: async () =>
         jsonResponse({
            IsErroredOnProcessing: false,
            ParsedResults: [{ ParsedText: 'HELLO WORLD' }]
         })
   })
   assert.equal(ocrText, 'HELLO WORLD')

   const igStory = await fetchMirrorInstagramStory('https://www.instagram.com/stories/nasa/123/', {
      fetchFn: async (input) => {
         const u = String(input)
         if (u.includes('9xbuddy')) return jsonResponse({ status: true, data: { formats: [] } })
         if (u.includes('fastdl')) return jsonResponse({ status: false }, 503)
         if (u.includes('sssinstagram')) {
            return jsonResponse({
               status: true,
               data: { media: [{ url: 'https://cdn.ig/story.mp4', type: 'video' }] }
            })
         }
         return jsonResponse({ status: false }, 404)
      }
   })
   assert.deepEqual(igStory, [{ url: 'https://cdn.ig/story.mp4', type: 'video' }])
})

test('migrated mirror plugins (mediafire, autodl_mediafire, nobg, remini, ocr, igs, autodl_igs, smeme) work cleanly', async () => {
   assert.equal(isMediafireUrl('https://www.mediafire.com/file/abc/x/file'), true)
   assert.equal(isMediafireUrl('https://evilmediafire.com/file/abc'), false)
   assert.equal(isInstagramStoryUrl('https://instagram.com/stories/nasa/123'), true)
   assert.equal(isInstagramStoryUrl('https://instagram.com/p/123'), false)

   const mf = createMediafirePlugin({
      fetchMedia: async () => ({
         title: '../../etc/passwd',
         size: '10 MB',
         extension: 'txt',
         mime: 'text/plain',
         url: 'https://download.mediafire.com/safe.txt'
      })
   })
   const c1 = makePluginContext({ command: 'mediafire', args: ['https://www.mediafire.com/file/1/x/file'] })
   await mf.async(c1.msg, c1.ctx)
   assert.equal(c1.files[0].filename, 'passwd')
   assert.equal(c1.getLimits(), 1)

   const autoMf = createAutoDlMediafirePlugin({
      fetchMedia: async () => ({
         title: 'pack.zip',
         size: '10 MB',
         extension: 'zip',
         mime: 'application/zip',
         url: 'https://download.mediafire.com/pack.zip'
      })
   })
   const c2 = makePluginContext({ body: 'https://www.mediafire.com/file/1/pack.zip/file' })
   await autoMf.async(c2.msg, c2.ctx)
   assert.equal(c2.files.length, 1)
   assert.equal(c2.getLimits(), 1)

   const nobg = createNobgPlugin({
      uploadImage: async () => 'https://files.catbox.moe/in.png',
      removeBg: async () => PNG_HEADER
   })
   const c3 = makePluginContext({ command: 'nobg' })
   await nobg.async(c3.msg, c3.ctx)
   assert.deepEqual(c3.files[0].url, PNG_HEADER)
   assert.equal(c3.getLimits(), 1)

   const remini = createReminiPlugin({
      uploadImage: async () => 'https://files.catbox.moe/in.png',
      upscaleImage: async () => 'https://cdn.test/upscaled.jpg'
   })
   const c4 = makePluginContext({ command: 'remini' })
   await remini.async(c4.msg, c4.ctx)
   assert.equal(c4.files[0].url, 'https://cdn.test/upscaled.jpg')
   assert.equal(c4.getLimits(), 1)

   const ocr = createOcrPlugin({
      extractText: async () => 'SCAN OK'
   })
   const c5 = makePluginContext({ command: 'ocr' })
   await ocr.async(c5.msg, c5.ctx)
   assert.equal(c5.replies[0], 'SCAN OK')
   assert.equal(c5.getLimits(), 1)

   const igs = createIgsPlugin({
      fetchStory: async () => [{ url: 'https://cdn.ig/s.mp4', type: 'video' }]
   })
   const c6 = makePluginContext({ command: 'igs', args: ['https://instagram.com/stories/nasa/123'] })
   await igs.async(c6.msg, c6.ctx)
   assert.equal(c6.files[0].url, 'https://cdn.ig/s.mp4')
   assert.equal(c6.getLimits(), 1)

   const autoIgs = createAutoDlIgsPlugin({
      fetchStory: async () => []
   })
   const c7 = makePluginContext({ body: 'https://instagram.com/stories/nasa/123' })
   await autoIgs.async(c7.msg, c7.ctx)
   assert.ok(c7.replies[0].includes('@nasa'))
   assert.equal(c7.getLimits(), 0)

   const smeme = createSmemePlugin({
      uploadImage: async () => 'https://files.catbox.moe/bg.png'
   })
   const c8 = makePluginContext({ command: 'smeme', text: 'Top | Bottom' })
   await smeme.async(c8.msg, c8.ctx)
   assert.ok(String(c8.stickers[0].media).includes('background=https%3A%2F%2Ffiles.catbox.moe%2Fbg.png'))
   assert.equal(c8.getLimits(), 1)
})
