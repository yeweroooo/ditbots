import assert from 'node:assert/strict'
import test from 'node:test'
import {
   DEFAULT_SIPUTZX_BASE_URL,
   SiputzxError,
   fetchSiputzxBmkg,
   fetchSiputzxChord,
   fetchSiputzxFacebook,
   fetchSiputzxIgStalk,
   fetchSiputzxInstagram,
   fetchSiputzxPinterestMedia,
   fetchSiputzxStatus,
   fetchSiputzxThreads,
   fetchSiputzxTiktok,
   fetchSiputzxYoutubeMedia,
   getSiputzxBaseUrl,
   isSafeHttpUrl,
   normalizeMediaUrl,
   searchSiputzxImages,
   searchSiputzxPinterest,
   searchSiputzxWeb,
   searchSiputzxYoutube,
   siputzxFetchJson
} from '../src/lib/siputzx.js'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
   return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers }
   })
}

test('URL validation and baseUrl resolution reject unsafe protocols and credentials', () => {
   assert.equal(getSiputzxBaseUrl('https://api.siputzx.my.id/'), DEFAULT_SIPUTZX_BASE_URL)
   assert.throws(() => getSiputzxBaseUrl('ftp://api.siputzx.my.id'))
   assert.throws(() => getSiputzxBaseUrl('not-a-url'))

   assert.equal(isSafeHttpUrl('https://cdn.example.com/a.mp4'), true)
   assert.equal(isSafeHttpUrl('https://user:pass@cdn.example.com/a.mp4'), false)
   assert.equal(isSafeHttpUrl('javascript:alert(1)'), false)

   assert.equal(normalizeMediaUrl('/download/123'), null)
   assert.equal(normalizeMediaUrl('#local-converter'), null)
   assert.equal(normalizeMediaUrl('//i.ytimg.com/vi/abc/hq.jpg', false), null)
   assert.equal(normalizeMediaUrl('//i.ytimg.com/vi/abc/hq.jpg', true), 'https://i.ytimg.com/vi/abc/hq.jpg')
})

test('siputzxFetchJson retries once on 503, does not retry on 400, and rejects oversized payloads', async () => {
   let attempts503 = 0
   const res503 = await siputzxFetchJson<{ ok: boolean }>('/api/info/bmkg', undefined, {
      fetchFn: async () => {
         attempts503 += 1
         if (attempts503 === 1) return jsonResponse({ status: false, error: 'All nodes failed' }, 503)
         return jsonResponse({ status: true, data: { ok: true } }, 200)
      }
   })
   assert.equal(attempts503, 2)
   assert.equal(res503.data?.ok, true)

   let attempts400 = 0
   await assert.rejects(
      () =>
         siputzxFetchJson('/api/d/tiktok', { url: 'bad' }, {
            fetchFn: async () => {
               attempts400 += 1
               return jsonResponse({ status: false, error: 'Bad url' }, 400)
            }
         }),
      (err: unknown) => err instanceof SiputzxError && err.status === 400
   )
   assert.equal(attempts400, 1)

   await assert.rejects(
      () =>
         siputzxFetchJson('/api/info/bmkg', undefined, {
            fetchFn: async () =>
               new Response('{"status":true}', {
                  status: 200,
                  headers: { 'content-length': String(10 * 1024 * 1024) }
               })
         }),
      /exceeded/
   )
})

test('fetchSiputzxStatus, Bmkg, Chord, Web, Images, Pinterest search parse live shapes', async () => {
   const statusOk = await fetchSiputzxStatus({
      fetchFn: async () =>
         jsonResponse({
            info: { title: 'API Documentation', version: '1.0.0' },
            paths: { '/api/a': {}, '/api/b': {} }
         })
   })
   assert.equal(statusOk.ok, true)
   assert.equal(statusOk.endpointCount, 2)

   const bmkg = await fetchSiputzxBmkg({
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: {
               auto: {
                  Infogempa: {
                     gempa: {
                        Tanggal: '10 Des 2026',
                        Jam: '09:56:47 WIB',
                        Lintang: '5.30 LU',
                        Bujur: '95.69 BT',
                        Magnitude: '4.6',
                        Kedalaman: '12 km',
                        Wilayah: 'Aceh Besar',
                        Potensi: 'Dirasakan',
                        Dirasakan: 'IV Banda Aceh',
                        downloadShakemap: 'https://data.bmkg.go.id/map.jpg'
                     }
                  }
               }
            }
         })
   })
   assert.equal(bmkg?.magnitude, '4.6')
   assert.equal(bmkg?.time, '10 Des 2026 09:56:47 WIB')
   assert.equal(bmkg?.shakemapUrl, 'https://data.bmkg.go.id/map.jpg')

   const chord = await fetchSiputzxChord('lathi', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: [
               { title: 'Empty', detail: '' },
               { title: 'Lathi &amp; Soul', artist: 'Weird Genius', link: 'https://www.gitagram.com/x', detail: '[Intro]\nEm C' }
            ]
         })
   })
   assert.equal(chord?.title, 'Lathi & Soul')
   assert.equal(chord?.chord, '[Intro]\nEm C')

   const web = await searchSiputzxWeb('nodejs', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: {
               results: [
                  { title: 'Invalid', url: 'javascript:alert(1)', snippet: 'skip' },
                  { title: 'Node.js &amp; Docs', url: 'https://nodejs.org/', snippet: 'Runtime' }
               ]
            }
         })
   })
   assert.deepEqual(web, [{ title: 'Node.js & Docs', description: 'Runtime', url: 'https://nodejs.org/' }])

   const imgs = await searchSiputzxImages('cat', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: ['https://img.test/1.jpg', 'https://img.test/1.jpg', '/relative.jpg', 'https://img.test/2.png']
         })
   })
   assert.deepEqual(imgs, ['https://img.test/1.jpg', 'https://img.test/2.png'])

   const pins = await searchSiputzxPinterest('panda', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: [{ image_url: 'https://i.pinimg.com/1.jpg' }, { image_url: '' }, { image_url: 'https://i.pinimg.com/1.jpg' }]
         })
   })
   assert.deepEqual(pins, ['https://i.pinimg.com/1.jpg'])
})

test('fetchSiputzxFacebook selects HD and SD qualities cleanly', async () => {
   const fb = await fetchSiputzxFacebook('https://fb.watch/abc', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: {
               title: 'FB &amp; Clip',
               duration: '1:20',
               thumbnail: 'https://fbcdn.net/t.jpg',
               downloads: [
                  { quality: '360p (SD)', url: 'https://dl.snapcdn.app/sd' },
                  { quality: '720p (HD)', url: 'https://dl.snapcdn.app/hd' }
               ]
            }
         })
   })
   assert.deepEqual(fb, {
      title: 'FB & Clip',
      duration: '1:20',
      hd: 'https://dl.snapcdn.app/hd',
      sd: 'https://dl.snapcdn.app/sd',
      thumbnail: 'https://fbcdn.net/t.jpg'
   })
})

test('fetchSiputzxTiktok parses primary /api/d/tiktok and falls back to 9xbuddy on 503', async () => {
   const primary = await fetchSiputzxTiktok('https://vt.tiktok.com/abc', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: {
               success: true,
               id: '71065',
               author: 'TikTok',
               username: 'tiktok',
               description: 'hello',
               video: {
                  hd: { url: 'https://fastdl.muscdn.app/hd' },
                  sd: { url: 'https://fastdl.muscdn.app/sd' },
                  watermark: { url: 'https://fastdl.muscdn.app/wm' }
               },
               music: { title: 'Sound', url: 'https://fastdl.muscdn.app/mp3' },
               images: []
            }
         })
   })
   assert.equal(primary?.video, 'https://fastdl.muscdn.app/hd')
   assert.equal(primary?.videoWM, 'https://fastdl.muscdn.app/wm')
   assert.equal(primary?.audio, 'https://fastdl.muscdn.app/mp3')

   const fallback = await fetchSiputzxTiktok('https://vt.tiktok.com/abc', {
      fetchFn: async (input) => {
         const u = String(input)
         if (u.includes('/api/d/tiktok')) return jsonResponse({ status: false, error: 'All nodes failed' }, 503)
         return jsonResponse({
            status: true,
            data: {
               title: 'Fallback clip',
               formats: [
                  { external: true, ext: 'gif', url: '//savegif.com/x' },
                  { external: false, ext: 'mp4', quality: '1080p', url: 'https://v16.tiktokcdn.com/hd.mp4' },
                  { external: false, ext: 'mp4', quality: 'Backup - 1080p', url: 'https://o8.9xbud.com/bak' },
                  { external: false, ext: 'mp4', quality: 'download (watermarked)', url: 'https://v16.tiktokcdn.com/wm.mp4' },
                  { external: false, type: 'audio', ext: 'm4a', quality: 'Audio', url: 'https://v45.tiktokcdn.com/a.m4a' }
               ]
            }
         })
      }
   })
   assert.equal(fallback?.video, 'https://v16.tiktokcdn.com/hd.mp4')
   assert.equal(fallback?.videoWM, 'https://v16.tiktokcdn.com/wm.mp4')
   assert.equal(fallback?.audio, 'https://v45.tiktokcdn.com/a.m4a')
})

test('Instagram, Threads, Pinterest media, IgStalk, and YouTube adapters handle mirrors, trackers, and fallbacks', async () => {
   const igFallback = await fetchSiputzxInstagram('https://instagram.com/p/123', {
      fetchFn: async (input) => {
         const u = String(input)
         if (u.includes('/api/d/9xbuddy')) return jsonResponse({ status: true, data: { formats: [] } })
         return jsonResponse({
            status: true,
            data: {
               url: [
                  { url: 'https://media.ummy.net/get?1', ext: 'mp4', type: 'mp4' },
                  { url: 'https://media.ummy.net/get?2', ext: 'jpg', type: 'jpg' }
               ]
            }
         })
      }
   })
   assert.deepEqual(igFallback, [
      { url: 'https://media.ummy.net/get?1', type: 'video' },
      { url: 'https://media.ummy.net/get?2', type: 'image' }
   ])

   const threads = await fetchSiputzxThreads('https://www.threads.net/@u/post/1', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: {
               formats: [
                  { external: true, ext: 'mp3', url: '//offmp3.com/x' },
                  { external: false, type: 'video', ext: 'mp4', quality: 'original', url: 'https://scontent.cdninstagram.com/v.mp4' },
                  { external: false, type: 'video', ext: 'mp4', quality: 'Backup', url: 'https://o14.9xbud.com/v.mp4' }
               ]
            }
         })
   })
   assert.deepEqual(threads, [{ url: 'https://scontent.cdninstagram.com/v.mp4', type: 'video' }])

   const pinFull = await fetchSiputzxPinterestMedia('https://www.pinterest.com/pin/123/', {
      fetchFn: async (input) => {
         assert.ok(String(input).includes('/api/d/9xbuddy'))
         return jsonResponse({
            status: true,
            data: {
               formats: [
                  { external: false, type: 'image', ext: 'jpg', quality: '60x60', url: 'https://i.pinimg.com/60x60/a.jpg' },
                  { external: false, type: 'image', ext: 'jpg', quality: 'orig', url: 'https://i.pinimg.com/originals/a.jpg' }
               ]
            }
         })
      }
   })
   assert.deepEqual(pinFull, [{ url: 'https://i.pinimg.com/originals/a.jpg', type: 'image' }])

   const pinShort = await fetchSiputzxPinterestMedia('https://pin.it/6oMTJmFiq', {
      fetchFn: async (input) => {
         assert.ok(String(input).includes('/api/d/ummy'))
         return jsonResponse({
            status: true,
            data: {
               url: [
                  { url: 'https://ct.pinterest.com/ct.html#tracker', ext: 'mp4', type: 'mp4' },
                  { url: 'https://i.pinimg.com/originals/ok.jpg', ext: 'jpg', type: 'jpg' }
               ]
            }
         })
      }
   })
   assert.deepEqual(pinShort, [{ url: 'https://i.pinimg.com/originals/ok.jpg', type: 'image' }])

   const igProfile = await fetchSiputzxIgStalk('@nasaartemis', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: {
               result: [
                  {
                     user: {
                        username: 'nasaartemis',
                        full_name: 'NASA Artemis',
                        media_count: 3908,
                        follower_count: 5536404,
                        following_count: 68,
                        biography: 'Space',
                        is_private: false,
                        is_verified: true,
                        profile_pic_url_downloadable: 'https://instagram.fplm1-1.fna.fbcdn.net/pic.jpg'
                     }
                  }
               ]
            }
         })
   })
   assert.equal(igProfile?.username, 'nasaartemis')
   assert.equal(igProfile?.posts, 3908)
   assert.equal(igProfile?.photoUrl, 'https://instagram.fplm1-1.fna.fbcdn.net/pic.jpg')

   const ytSearch = await searchSiputzxYoutube('lathi', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: [
               { type: 'list', listId: 'RD1', title: 'Mix' },
               {
                  type: 'video',
                  videoId: '8uy7G2JXVSA',
                  url: 'https://youtube.com/watch?v=8uy7G2JXVSA',
                  title: 'Lathi',
                  timestamp: '3:07',
                  thumbnail: 'https://i.ytimg.com/vi/8uy7G2JXVSA/hq720.jpg',
                  views: 1000,
                  author: { name: 'Weird Genius' }
               }
            ]
         })
   })
   assert.equal(ytSearch.length, 1)
   assert.equal(ytSearch[0].videoId, '8uy7G2JXVSA')

   const ytAudio = await fetchSiputzxYoutubeMedia('https://youtu.be/8uy7G2JXVSA', 'audio', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: {
               title: 'Lathi / Track',
               duration: '3:06',
               thumb: '//i.ytimg.com/vi/8uy7G2JXVSA/hqdefault.jpg',
               formats: [
                  { external: true, type: 'audio', ext: 'mp3', url: '//offmp3.com/x' },
                  { external: false, type: 'audio', ext: 'm4a', quality: 'Backup - 128kbps', url: 'https://c9.9xbud.com/down/bad' },
                  { external: false, type: 'audio', ext: 'm4a', quality: '128kbps', size: '2.87 MB', url: 'https://rr1.googlevideo.com/audio' }
               ]
            }
         })
   })
   assert.equal(ytAudio?.url, 'https://rr1.googlevideo.com/audio')
   assert.equal(ytAudio?.thumbnail, 'https://i.ytimg.com/vi/8uy7G2JXVSA/hqdefault.jpg')
   assert.equal(ytAudio?.size, '2.87 MB')

   const ytVideo = await fetchSiputzxYoutubeMedia('https://youtu.be/8uy7G2JXVSA', 'video', {
      fetchFn: async () =>
         jsonResponse({
            status: true,
            data: {
               meta: { title: 'Lathi', duration: '3:06' },
               thumb: 'https://i.ytimg.com/vi/8uy7G2JXVSA/hqdefault.jpg',
               url: [
                  { url: 'https://du.sf-converter.com/x', ext: 'mp4', quality: '720', isConverterUI: true },
                  { url: 'https://rr1.googlevideo.com/noaudio', ext: 'mp4', quality: '720', no_audio: true },
                  { url: 'https://rr1.googlevideo.com/360', ext: 'mp4', quality: '360', no_audio: false }
               ]
            }
         })
   })
   assert.equal(ytVideo?.url, 'https://rr1.googlevideo.com/360')
   assert.equal(ytVideo?.quality, '360p')
})
