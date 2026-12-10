import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { Utils } from '@neoxr/zapo'
import type { SiputzxFacebookMedia } from '../src/lib/siputzx.js'
import { createAutoDlFbPlugin } from '../src/plugins/_events/downloader/autodl_fb.js'
import {
   createFacebookPlugin,
   defaultShortenUrl,
   isFacebookUrl
} from '../src/plugins/downloader/facebook.js'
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

interface MockContextOptions {
   args?: string[]
   body?: string
   command?: string
   premium?: boolean
   maxUpload?: number
   maxUploadFree?: number
   getSizeFromUrl?: (url: string) => Promise<string>
}

function createMockContext(options: MockContextOptions = {}): {
   ctx: PluginContext
   msg: ZapoMessage
   replies: string[]
   reacts: string[]
   hitstats: Array<{ cmd: string; who: string }>
   sentFiles: Array<{
      url: Buffer | string
      filename?: string
      caption?: string
      options?: Record<string, unknown>
   }>
   getLimitCalls: () => number
} {
   const replies: string[] = []
   const reacts: string[] = []
   const hitstats: Array<{ cmd: string; who: string }> = []
   const sentFiles: Array<{
      url: Buffer | string
      filename?: string
      caption?: string
      options?: Record<string, unknown>
   }> = []
   let limitCalls = 0

   const sock = {
      reply: async (_jid: string, text: string) => {
         replies.push(text)
      },
      sendReact: async (_jid: string, emoji: string) => {
         reacts.push(emoji)
      },
      sendFile: async (
         _jid: string,
         url: Buffer | string,
         filename?: string,
         caption?: string,
         _quoted?: ZapoMessage | null,
         fileOptions?: Record<string, unknown>
      ) => {
         sentFiles.push({ url, filename, caption, options: fileOptions })
      }
   } as unknown as ZapoSocket

   const args = options.args ?? []
   const command = options.command ?? 'fb'
   const body = options.body ?? `.${command} ${args.join(' ')}`.trim()
   const msg = {
      id: 'fb-1',
      chat: '628111111111@s.whatsapp.net',
      sender: '628111111111@s.whatsapp.net',
      isGroup: false,
      fromMe: false,
      mtype: 'conversation',
      body,
      key: { remoteJid: '628111111111@s.whatsapp.net', id: 'fb-1' },
      download: async () => null,
      reply: async () => undefined,
      react: async () => undefined
   } as ZapoMessage

   const customUtils = {
      ...Utils,
      hitstat: (cmd: string, who: string) => {
         hitstats.push({ cmd, who })
      },
      getSizeFromUrl: options.getSizeFromUrl ?? (async () => '12 MB')
   }

   const ctx = {
      client: sock,
      args,
      text: args.join(' '),
      body,
      isPrefix: '.',
      prefixes: ['.'],
      command,
      groupMetadata: {},
      participants: [],
      users: { premium: options.premium ?? false } as PluginContext['users'],
      chats: undefined,
      groupSet: {} as PluginContext['groupSet'],
      setting: {} as PluginContext['setting'],
      isOwner: false,
      isAdmin: false,
      isBotAdmin: false,
      plugins: {},
      Config: {
         max_upload: options.maxUpload ?? 150,
         max_upload_free: options.maxUploadFree ?? 50
      } as PluginContext['Config'],
      blockList: [],
      ctx: {} as PluginContext['ctx'],
      store: {},
      system: {} as PluginContext['system'],
      connector: {},
      Utils: customUtils,
      limitter: () => {
         limitCalls += 1
      }
   } satisfies PluginContext

   return { ctx, msg, replies, reacts, hitstats, sentFiles, getLimitCalls: () => limitCalls }
}

test('isFacebookUrl accepts Facebook domains and rejects spoofed, non-http, and credentialed URLs', () => {
   const validUrls = [
      'https://facebook.com/reel/123456',
      'https://www.facebook.com/watch/?v=123456',
      'https://m.facebook.com/story.php?story_fbid=1&id=2',
      'http://web.facebook.com/video.php?v=123',
      '  https://fb.watch/7B5KBCgdO3/  ',
      'https://fb.com/12345'
   ]
   for (const url of validUrls) {
      assert.equal(isFacebookUrl(url), true, `Expected valid: ${url}`)
   }

   const invalidUrls = [
      '',
      'not a url',
      'https://facebook.com.evil.com/watch',
      'https://evilfacebook.com/watch',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'https://user:pass@facebook.com/watch?v=1'
   ]
   for (const url of invalidUrls) {
      assert.equal(isFacebookUrl(url), false, `Expected invalid: ${url}`)
   }
})

test('facebook plugin replies with example usage when URL argument is missing', async () => {
   let fetchCalled = false
   const plugin = createFacebookPlugin({
      fetchMedia: async () => {
         fetchCalled = true
         return null
      }
   })

   const { ctx, msg, replies, reacts, sentFiles, getLimitCalls } = createMockContext({ args: [] })
   await plugin.async(msg, ctx)

   assert.equal(fetchCalled, false)
   assert.equal(reacts.length, 0)
   assert.equal(sentFiles.length, 0)
   assert.equal(getLimitCalls(), 0)
   assert.equal(replies.length, 1)
   assert.ok(replies[0].includes('.fb'))
   assert.ok(replies[0].includes('https://fb.watch/'))
})

test('facebook plugin replies with invalid status for non-Facebook URLs', async () => {
   let fetchCalled = false
   const plugin = createFacebookPlugin({
      fetchMedia: async () => {
         fetchCalled = true
         return null
      }
   })

   const { ctx, msg, replies, reacts, sentFiles, getLimitCalls } = createMockContext({
      args: ['https://example.com/video.mp4']
   })
   await plugin.async(msg, ctx)

   assert.equal(fetchCalled, false)
   assert.equal(reacts.length, 0)
   assert.equal(sentFiles.length, 0)
   assert.equal(getLimitCalls(), 0)
   assert.deepEqual(replies, [TEST_STATUS.invalid])
})

test('facebook plugin sends HD video with caption and treats 500 KB as non-document without globalThis.Api', async () => {
   const previousApi = globalThis.Api
   delete (globalThis as { Api?: unknown }).Api

   const hdUrl = 'https://dl.snapcdn.app/get?token=hd'
   const sdUrl = 'https://dl.snapcdn.app/get?token=sd'
   let requestedUrl = ''

   try {
      const plugin = createFacebookPlugin({
         fetchMedia: async (url) => {
            requestedUrl = url
            return {
               title: 'Sample Reel',
               duration: '00:15',
               hd: hdUrl,
               sd: sdUrl,
               thumbnail: null
            }
         }
      })

      const { ctx, msg, replies, reacts, sentFiles, getLimitCalls } = createMockContext({
         args: ['  https://fb.watch/7B5KBCgdO3  '],
         getSizeFromUrl: async () => '500 KB'
      })
      await plugin.async(msg, ctx)

      assert.equal(requestedUrl, 'https://fb.watch/7B5KBCgdO3')
      assert.deepEqual(reacts, ['🕒'])
      assert.equal(replies.length, 0)
      assert.equal(sentFiles.length, 1)
      assert.equal(sentFiles[0].url, hdUrl)
      assert.match(String(sentFiles[0].filename), /\.mp4$/)
      assert.equal(sentFiles[0].caption, 'Sample Reel\n◦ *Duration* : 00:15\n◦ *Quality* : HD')
      assert.deepEqual(sentFiles[0].options, { document: false })
      assert.equal(getLimitCalls(), 1)
   } finally {
      globalThis.Api = previousApi
   }
})

test('facebook plugin switches to document mode above 99 MB', async () => {
   const hdUrl = 'https://dl.snapcdn.app/get?token=hd'
   const plugin = createFacebookPlugin({
      fetchMedia: async () => ({
         title: 'Long Video',
         duration: '',
         hd: hdUrl,
         sd: null,
         thumbnail: null
      })
   })

   const under = createMockContext({
      args: ['https://www.facebook.com/watch/?v=1'],
      premium: true,
      maxUpload: 150,
      getSizeFromUrl: async () => '99 MB'
   })
   await plugin.async(under.msg, under.ctx)
   assert.deepEqual(under.sentFiles[0].options, { document: false })
   assert.equal(under.sentFiles[0].caption, 'Long Video\n◦ *Quality* : HD')

   const over = createMockContext({
      args: ['https://www.facebook.com/watch/?v=1'],
      premium: true,
      maxUpload: 150,
      getSizeFromUrl: async () => '100 MB'
   })
   await plugin.async(over.msg, over.ctx)
   assert.deepEqual(over.sentFiles[0].options, { document: true })
   assert.equal(over.getLimitCalls(), 1)
})

test('facebook plugin falls back from oversize HD to SD when SD fits upload limit', async () => {
   const hdUrl = 'https://dl.snapcdn.app/get?token=hd'
   const sdUrl = 'https://dl.snapcdn.app/get?token=sd'
   const plugin = createFacebookPlugin({
      fetchMedia: async () => ({
         title: 'HD Too Big',
         duration: '01:02',
         hd: hdUrl,
         sd: sdUrl,
         thumbnail: null
      })
   })

   const { ctx, msg, replies, sentFiles, getLimitCalls } = createMockContext({
      args: ['https://www.facebook.com/reel/999'],
      premium: false,
      maxUploadFree: 50,
      getSizeFromUrl: async (url) => (url === hdUrl ? '80 MB' : '15 MB')
   })
   await plugin.async(msg, ctx)

   assert.equal(replies.length, 0)
   assert.equal(sentFiles.length, 1)
   assert.equal(sentFiles[0].url, sdUrl)
   assert.equal(sentFiles[0].caption, 'HD Too Big\n◦ *Duration* : 01:02\n◦ *Quality* : SD')
   assert.deepEqual(sentFiles[0].options, { document: false })
   assert.equal(getLimitCalls(), 1)
})

test('facebook plugin blocks free user when all qualities exceed limit without calling shortener', async () => {
   let shortenerCalled = false
   const plugin = createFacebookPlugin({
      fetchMedia: async () => ({
         title: 'Huge Video',
         duration: '10:00',
         hd: 'https://dl.snapcdn.app/get?token=hd',
         sd: 'https://dl.snapcdn.app/get?token=sd',
         thumbnail: null
      }),
      shortenUrl: async (url) => {
         shortenerCalled = true
         return url
      }
   })

   const { ctx, msg, replies, sentFiles, getLimitCalls } = createMockContext({
      args: ['https://fb.watch/huge123'],
      premium: false,
      maxUpload: 150,
      maxUploadFree: 50,
      getSizeFromUrl: async (url) => (url.includes('token=hd') ? '90 MB' : '65 MB')
   })
   await plugin.async(msg, ctx)

   assert.equal(shortenerCalled, false)
   assert.equal(sentFiles.length, 0)
   assert.equal(getLimitCalls(), 0)
   assert.equal(replies.length, 1)
   assert.ok(replies[0].includes('65 MB'))
   assert.ok(replies[0].includes('50 MB'))
   assert.ok(replies[0].includes('150 MB'))
})

test('facebook plugin sends shortened URL to premium user when oversize and defaultShortenUrl falls back cleanly', async () => {
   const hdUrl = 'https://dl.snapcdn.app/get?token=hd'
   let shortenedInput = ''
   const plugin = createFacebookPlugin({
      fetchMedia: async () => ({
         title: 'Huge Premium Video',
         duration: '20:00',
         hd: hdUrl,
         sd: null,
         thumbnail: null
      }),
      shortenUrl: async (url) => {
         shortenedInput = url
         return 'https://short.test/fb1'
      }
   })

   const { ctx, msg, replies, sentFiles, getLimitCalls } = createMockContext({
      args: ['https://fb.watch/hugeprem'],
      premium: true,
      maxUpload: 150,
      getSizeFromUrl: async () => '220 MB'
   })
   await plugin.async(msg, ctx)

   assert.equal(shortenedInput, hdUrl)
   assert.equal(sentFiles.length, 0)
   assert.equal(getLimitCalls(), 0)
   assert.equal(replies.length, 1)
   assert.ok(replies[0].includes('220 MB'))
   assert.ok(replies[0].includes('https://short.test/fb1'))

   assert.equal(
      await defaultShortenUrl(hdUrl, async () => ({ data: { url: 'https://short.test/ok' } })),
      'https://short.test/ok'
   )
   assert.equal(await defaultShortenUrl(hdUrl, async () => ({ data: {} })), hdUrl)
   assert.equal(
      await defaultShortenUrl(hdUrl, async () => {
         throw new Error('shortener down')
      }),
      hdUrl
   )
})

test('facebook plugin replies fail when fetchMedia returns null or empty links', async () => {
   for (const media of [
      null,
      { title: 'Empty', duration: '', hd: null, sd: null, thumbnail: null } satisfies SiputzxFacebookMedia
   ]) {
      const plugin = createFacebookPlugin({
         fetchMedia: async () => media
      })
      const { ctx, msg, replies, sentFiles, getLimitCalls } = createMockContext({
         args: ['https://fb.watch/empty']
      })
      await plugin.async(msg, ctx)

      assert.deepEqual(replies, [TEST_STATUS.fail])
      assert.equal(sentFiles.length, 0)
      assert.equal(getLimitCalls(), 0)
   }
})

test('autodl_fb ignores non-Facebook links and caps deduplicated links to 3 without globalThis.Api', async () => {
   const previousApi = globalThis.Api
   delete (globalThis as { Api?: unknown }).Api

   const fetchedUrls: string[] = []
   try {
      const ignored = createAutoDlFbPlugin({
         fetchMedia: async () => {
            fetchedUrls.push('should-not-run')
            return null
         }
      })
      const ignoredCtx = createMockContext({
         body: 'check https://facebook.com.evil.com/x and https://evil.com/?ref=facebook.com'
      })
      await ignored.async(ignoredCtx.msg, ignoredCtx.ctx)
      assert.equal(fetchedUrls.length, 0)
      assert.equal(ignoredCtx.reacts.length, 0)

      const plugin = createAutoDlFbPlugin({
         fetchMedia: async (url) => {
            fetchedUrls.push(url)
            return {
               title: `Clip ${fetchedUrls.length}`,
               duration: '00:10',
               hd: `https://dl.snapcdn.app/get?n=${fetchedUrls.length}`,
               sd: null,
               thumbnail: null
            }
         }
      })

      const { ctx, msg, replies, reacts, hitstats, sentFiles, getLimitCalls } = createMockContext({
         body: [
            'https://facebook.com/reel/1',
            'https://fb.watch/dup2',
            'https://fb.watch/dup2',
            'https://fb.com/three3',
            'https://www.facebook.com/watch/?v=4'
         ].join(' ')
      })
      await plugin.async(msg, ctx)

      assert.deepEqual(fetchedUrls, [
         'https://facebook.com/reel/1',
         'https://fb.watch/dup2',
         'https://fb.com/three3'
      ])
      assert.deepEqual(reacts, ['🕒'])
      assert.deepEqual(hitstats, [{ cmd: 'fb', who: msg.sender }])
      assert.equal(replies.length, 0)
      assert.equal(sentFiles.length, 3)
      assert.equal(getLimitCalls(), 1)
   } finally {
      globalThis.Api = previousApi
   }
})

test('autodl_fb spends limit only when at least one link delivers and maps errors cleanly', async () => {
   const previousConsoleError = console.error
   console.error = () => undefined

   try {
      const failingPlugin = createAutoDlFbPlugin({
         fetchMedia: async () => {
            throw new Error('network error')
         }
      })
      const failCtx = createMockContext({ body: 'https://fb.watch/broken' })
      await failingPlugin.async(failCtx.msg, failCtx.ctx)
      assert.deepEqual(failCtx.replies, [TEST_STATUS.error])
      assert.equal(failCtx.getLimitCalls(), 0)

      let callCount = 0
      const partialPlugin = createAutoDlFbPlugin({
         fetchMedia: async () => {
            callCount += 1
            if (callCount === 1) {
               return {
                  title: 'First OK',
                  duration: '00:05',
                  hd: 'https://dl.snapcdn.app/get?n=1',
                  sd: null,
                  thumbnail: null
               }
            }
            return null
         }
      })

      const partialCtx = createMockContext({
         body: 'https://fb.watch/first https://fb.watch/second'
      })
      await partialPlugin.async(partialCtx.msg, partialCtx.ctx)
      assert.equal(partialCtx.sentFiles.length, 1)
      assert.deepEqual(partialCtx.replies, [TEST_STATUS.fail])
      assert.equal(partialCtx.getLimitCalls(), 1)
   } finally {
      console.error = previousConsoleError
   }
})
