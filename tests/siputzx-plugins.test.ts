import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { Utils } from '@neoxr/zapo'
import { createCheckApiPlugin } from '../src/plugins/miscs/checkapi.js'
import { createChordPlugin } from '../src/plugins/searching/chord.js'
import { createGoogleSearchPlugin } from '../src/plugins/searching/google.js'
import { createPinterestSearchPlugin } from '../src/plugins/searching/pinterest.js'
import { createGempaPlugin } from '../src/plugins/utilities/gempa.js'
import { cleanIgUsername, createIgStalkPlugin } from '../src/plugins/utilities/igstalk.js'
import { createInstagramPlugin } from '../src/plugins/downloader/instagram.js'
import { createPinPlugin } from '../src/plugins/downloader/pin.js'
import { createPlayPlugin } from '../src/plugins/downloader/play.js'
import { createThreadsPlugin } from '../src/plugins/downloader/threads.js'
import { createTiktokPlugin } from '../src/plugins/downloader/tiktok.js'
import { createYoutubePlugin } from '../src/plugins/downloader/youtube.js'
import { clearYtsSessions, createYtsPlugin } from '../src/plugins/downloader/yts.js'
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
let previousFooter: string | undefined
let previousApi: typeof globalThis.Api | undefined

beforeEach(() => {
   previousStatus = globalThis.status
   previousFooter = globalThis.footer
   previousApi = globalThis.Api
   globalThis.status = TEST_STATUS
   globalThis.footer = 'ditbots-test-footer'
   delete (globalThis as { Api?: unknown }).Api
   clearYtsSessions()
})

afterEach(() => {
   if (previousStatus === undefined) delete (globalThis as { status?: unknown }).status
   else globalThis.status = previousStatus

   if (previousFooter === undefined) delete (globalThis as { footer?: unknown }).footer
   else globalThis.footer = previousFooter

   globalThis.Api = previousApi
})

function makeContext(overrides: Partial<PluginContext> = {}) {
   const replies: string[] = []
   const files: Array<{ url: unknown; filename?: string; caption?: string; options?: Record<string, unknown> }> = []
   const albums: unknown[] = []
   const modifies: string[] = []
   let limits = 0

   const sock = {
      reply: async (_jid: string, text: string) => {
         replies.push(text)
      },
      sendReact: async () => undefined,
      sendFile: async (
         _jid: string,
         url: unknown,
         filename?: string,
         caption?: string,
         _quoted?: unknown,
         options?: Record<string, unknown>
      ) => {
         files.push({ url, filename, caption, options })
      },
      sendAlbumMessage: async (_jid: string, items: unknown[]) => {
         albums.push(items)
      },
      sendMessageModify: async (_jid: string, caption: string) => {
         modifies.push(caption)
      }
   } as unknown as ZapoSocket

   const msg = {
      id: 'p-1',
      chat: '123@s.whatsapp.net',
      sender: '123@s.whatsapp.net',
      isGroup: false,
      fromMe: false,
      mtype: 'conversation',
      body: '',
      key: { remoteJid: '123@s.whatsapp.net', id: 'p-1' },
      download: async () => null,
      reply: async () => undefined,
      react: async () => undefined
   } as ZapoMessage

   const customUtils = {
      ...Utils,
      getSizeFromUrl: async () => '8 MB',
      fetchAsBuffer: async () => Buffer.from('thumb'),
      generateImageThumbnail: async () => Buffer.from('jpeg')
   }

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
      users: { premium: false } as PluginContext['users'],
      chats: undefined,
      groupSet: {} as PluginContext['groupSet'],
      setting: { icon: null } as PluginContext['setting'],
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
      Utils: customUtils,
      limitter: () => {
         limits += 1
      },
      ...overrides
   }

   return { ctx, msg, replies, files, albums, modifies, getLimits: () => limits }
}

test('checkapi, gempa, igstalk, chord, pinterest, google plugins work without globalThis.Api', async () => {
   const checkapi = createCheckApiPlugin({
      fetchStatus: async () => ({
         ok: true,
         latencyMs: 42,
         baseUrl: 'https://api.siputzx.my.id',
         endpointCount: 197,
         title: 'API Documentation',
         version: '1.0.0'
      })
   })
   const c1 = makeContext({ command: 'checkapi' })
   await checkapi.async(c1.msg, c1.ctx)
   assert.ok(c1.replies[0].includes('Online √'))
   assert.ok(c1.replies[0].includes('197'))

   const gempa = createGempaPlugin({
      fetchGempa: async () => ({
         latitude: '5.30 LU',
         longitude: '95.69 BT',
         magnitude: '4.6',
         depth: '12 km',
         time: '10 Des 2026',
         location: 'Aceh Besar',
         potential: 'Aman',
         felt: 'IV Banda Aceh',
         shakemapUrl: 'https://data.bmkg.go.id/m.jpg'
      })
   })
   const c2 = makeContext({ command: 'gempa' })
   await gempa.async(c2.msg, c2.ctx)
   assert.ok(c2.modifies[0].includes('Aceh Besar'))
   assert.equal(c2.getLimits(), 1)

   assert.equal(cleanIgUsername('https://instagram.com/@nasa.artemis/'), 'nasa.artemis')
   const igstalk = createIgStalkPlugin({
      fetchProfile: async () => ({
         username: 'nasaartemis',
         fullName: 'NASA Artemis',
         posts: 10,
         followers: 20,
         following: 5,
         bio: 'Moon',
         isPrivate: false,
         isVerified: true,
         photoUrl: 'https://cdn.test/p.jpg'
      })
   })
   const c3 = makeContext({ command: 'igstalk', args: ['@nasaartemis'] })
   await igstalk.async(c3.msg, c3.ctx)
   assert.equal(c3.files[0].url, 'https://cdn.test/p.jpg')
   assert.equal(c3.getLimits(), 1)

   const chord = createChordPlugin({
      fetchChord: async () => ({ title: 'Lathi', artist: 'Weird Genius', link: null, chord: '[Intro]\nEm C' })
   })
   const c4 = makeContext({ command: 'chord', text: 'lathi' })
   await chord.async(c4.msg, c4.ctx)
   assert.ok(c4.replies[0].includes('[Intro]'))
   assert.equal(c4.getLimits(), 1)

   const pinSearch = createPinterestSearchPlugin({
      searchImages: async () => ['https://i.pinimg.com/1.jpg', 'https://i.pinimg.com/2.jpg']
   })
   const c5 = makeContext({ command: 'pinterest', text: 'panda' })
   await pinSearch.async(c5.msg, c5.ctx)
   assert.equal(c5.albums.length, 1)
   assert.equal(c5.getLimits(), 1)

   const googleSearch = createGoogleSearchPlugin({
      searchWeb: async () => [{ title: 'Node.js', description: 'JS runtime', url: 'https://nodejs.org/' }],
      searchImages: async () => []
   })
   const c6 = makeContext({ command: 'google', text: 'nodejs' })
   await googleSearch.async(c6.msg, c6.ctx)
   assert.ok(c6.replies[0].includes('https://nodejs.org/'))
   assert.equal(c6.getLimits(), 1)
})

test('tiktok, ig, threads, pin, youtube, play, yts downloaders route cleanly without globalThis.Api', async () => {
   const tt = createTiktokPlugin({
      fetchTiktok: async () => ({
         id: '1',
         authorName: 'A',
         authorHandle: 'a',
         caption: 'cap',
         video: 'https://cdn.test/v.mp4',
         videoWM: 'https://cdn.test/wm.mp4',
         audio: 'https://cdn.test/a.mp3',
         musicTitle: 'song',
         photos: []
      })
   })
   const t1 = makeContext({ command: 'tikmp3', args: ['https://vt.tiktok.com/abc'] })
   await tt.async(t1.msg, t1.ctx)
   assert.equal(t1.files[0].url, 'https://cdn.test/a.mp3')
   assert.equal(t1.getLimits(), 1)

   const ig = createInstagramPlugin({
      fetchMedia: async () => [{ url: 'https://cdn.test/ig.mp4', type: 'video' }]
   })
   const t2 = makeContext({ command: 'ig', args: ['https://www.instagram.com/p/CK0tLXyAzEI/'] })
   await ig.async(t2.msg, t2.ctx)
   assert.equal(t2.files[0].url, 'https://cdn.test/ig.mp4')
   assert.equal(t2.getLimits(), 1)

   const threads = createThreadsPlugin({
      fetchMedia: async () => [{ url: 'https://cdn.test/th.mp4', type: 'video' }]
   })
   const t3 = makeContext({ command: 'threads', args: ['https://www.threads.net/@u/post/1'] })
   await threads.async(t3.msg, t3.ctx)
   assert.equal(t3.files[0].url, 'https://cdn.test/th.mp4')
   assert.equal(t3.getLimits(), 1)

   const pin = createPinPlugin({
      fetchMedia: async () => [{ url: 'https://i.pinimg.com/orig.jpg', type: 'image' }]
   })
   const t4 = makeContext({ command: 'pin', args: ['https://pin.it/6oMTJmFiq'] })
   await pin.async(t4.msg, t4.ctx)
   assert.equal(t4.files[0].url, 'https://i.pinimg.com/orig.jpg')
   assert.equal(t4.getLimits(), 1)

   const yt = createYoutubePlugin({
      fetchMedia: async (_url, kind) => ({
         title: 'Lathi',
         duration: '3:06',
         thumbnail: 'https://i.ytimg.com/vi/8uy7G2JXVSA/hqdefault.jpg',
         url: kind === 'audio' ? 'https://rr1.googlevideo.com/a' : 'https://rr1.googlevideo.com/v',
         quality: kind === 'audio' ? '128kbps' : '360p',
         size: '10 MB',
         ext: kind === 'audio' ? 'm4a' : 'mp4',
         filename: kind === 'audio' ? 'Lathi.m4a' : 'Lathi.mp4'
      })
   })
   const t5 = makeContext({ command: 'ytmp3', args: ['https://youtu.be/8uy7G2JXVSA'] })
   await yt.async(t5.msg, t5.ctx)
   assert.equal(t5.files[0].url, 'https://rr1.googlevideo.com/a')
   assert.equal(t5.modifies.length, 1)
   assert.equal(t5.getLimits(), 1)

   const play = createPlayPlugin({
      searchVideos: async () => [
         {
            videoId: '8uy7G2JXVSA',
            url: 'https://youtube.com/watch?v=8uy7G2JXVSA',
            title: 'Lathi',
            duration: '3:07',
            thumbnail: 'https://i.ytimg.com/vi/8uy7G2JXVSA/hq720.jpg',
            views: 100,
            author: 'Weird Genius'
         }
      ],
      fetchMedia: async () => ({
         title: 'Lathi',
         duration: '3:06',
         thumbnail: null,
         url: 'https://rr1.googlevideo.com/a',
         quality: '128kbps',
         size: '4 MB',
         ext: 'm4a',
         filename: 'Lathi.m4a'
      })
   })
   const t6 = makeContext({ command: 'play', text: 'lathi' })
   await play.async(t6.msg, t6.ctx)
   assert.equal(t6.files[0].url, 'https://rr1.googlevideo.com/a')
   assert.equal(t6.getLimits(), 1)

   const yts = createYtsPlugin({
      searchVideos: async () => [
         {
            videoId: '8uy7G2JXVSA',
            url: 'https://youtube.com/watch?v=8uy7G2JXVSA',
            title: 'Lathi',
            duration: '3:07',
            thumbnail: null,
            views: 100,
            author: 'Weird Genius'
         }
      ],
      fetchMedia: async () => ({
         title: 'Lathi',
         duration: '3:06',
         thumbnail: null,
         url: 'https://rr1.googlevideo.com/v',
         quality: '360p',
         size: '10 MB',
         ext: 'mp4',
         filename: 'Lathi.mp4'
      })
   })
   const t7 = makeContext({ command: 'yts', text: 'lathi' })
   await yts.async(t7.msg, t7.ctx)
   assert.ok(t7.replies[0].includes('Lathi'))

   const t8 = makeContext({ command: 'mp4', text: '1' })
   await yts.async(t8.msg, t8.ctx)
   assert.equal(t8.files[0].url, 'https://rr1.googlevideo.com/v')
   assert.equal(t8.getLimits(), 1)
})
