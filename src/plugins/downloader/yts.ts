import { BoundedTtlMap } from '../../lib/cache.js'
import { sanitizeFilename, truncateOutput } from '../../lib/security.js'
import {
   fetchSiputzxYoutubeMedia,
   searchSiputzxYoutube,
   type SiputzxYoutubeMedia,
   type SiputzxYoutubeSearchItem
} from '../../lib/siputzx.js'
import type { PluginDefinition, ZapoMessage } from '../../types/bot.js'

interface YtSearchVideo {
   videoId?: string
   url: string
   title: string
   timestamp?: string
   views?: number
}

interface YtSearchResponse {
   all?: YtSearchVideo[]
}

export interface YtsPluginDeps {
   searchVideos: (query: string) => Promise<SiputzxYoutubeSearchItem[]>
   fallbackSearch: (query: string) => Promise<YtSearchResponse>
   fetchMedia: (url: string, kind: 'audio' | 'video') => Promise<SiputzxYoutubeMedia | null>
}

type YtSearchFn = (query: string) => Promise<YtSearchResponse>

type SendFileWithQuotedOptions = (
   jid: string,
   file: Buffer | string,
   filename?: string,
   caption?: string,
   quoted?: ZapoMessage | null,
   options?: Record<string, unknown>,
   quotedOptions?: Record<string, unknown>
) => Promise<unknown>

const YT_SEARCH_MODULE = 'yt-search'
const ytsSessions = new BoundedTtlMap<string, string[]>({
   maxSize: 200,
   ttlMs: 60_000
})

async function defaultFallbackSearch(query: string): Promise<YtSearchResponse> {
   const mod = (await import(YT_SEARCH_MODULE)) as { default?: YtSearchFn } | YtSearchFn
   const fn = typeof mod === 'function' ? mod : mod.default
   if (typeof fn !== 'function') {
      throw new Error('yt-search module did not export a callable search function.')
   }
   return fn(query)
}

export function clearYtsSessions(): void {
   ytsSessions.clear()
}

export function createYtsPlugin(deps: Partial<YtsPluginDeps> = {}): PluginDefinition {
   const searchVideos = deps.searchVideos ?? ((query: string) => searchSiputzxYoutube(query))
   const fallbackSearch = deps.fallbackSearch ?? defaultFallbackSearch
   const fetchMedia =
      deps.fetchMedia ?? ((url: string, kind: 'audio' | 'video') => fetchSiputzxYoutubeMedia(url, kind))

   return {
      usage: ['ytsearch'],
      hidden: ['yts', 'ytfind', 'mp3', 'mp4'],
      use: 'query',
      category: 'downloader',
      async: async (m, { client, text, isPrefix, command, users, setting, Config, Utils, limitter }) => {
         try {
            if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'lathi'), m)

            const results = ytsSessions.get(m.sender)
            const index = parseInt(text, 10)

            if (/mp3|mp4/i.test(command)) {
               if (!results || Number.isNaN(index)) {
                  return client.reply(m.chat, Utils.texted('bold', '❌ Session expired. Search again.'), m)
               }
               if (index < 1 || index > results.length) {
                  return client.reply(m.chat, Utils.texted('bold', '❌ Invalid selection.'), m)
               }

               await client.sendReact(m.chat, '🕒', m.key)
               const url = results[index - 1]
               const isVideo = command.toLowerCase() === 'mp4'

               const media = await fetchMedia(url, isVideo ? 'video' : 'audio').catch(() => null)
               if (!media) {
                  return client.reply(m.chat, global.status.fail, m)
               }

               const size = media.size || (await Utils.getSizeFromUrl(media.url).catch(() => '0 MB'))
               const chSize = Utils.sizeLimit(size, users.premium ? Config.max_upload : Config.max_upload_free)
               if (chSize.oversize) {
                  const isOver = users.premium
                     ? `💀 File size (${size}) exceeds the maximum limit.`
                     : `⚠️ File size (${size}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
                  return client.reply(m.chat, isOver, m)
               }

               const thumb = media.thumbnail
                  ? await Utils.fetchAsBuffer(media.thumbnail).catch(() => null)
                  : null
               const jpeg = thumb ? await Utils.generateImageThumbnail(thumb).catch(() => null) : null

               let caption = `乂  *Y T - ${command.toUpperCase().split('').join(' ')}*\n\n`
               caption += `   ◦  *Title* : ${media.title}\n`
               caption += `   ◦  *Size* : ${size}\n`
               caption += `   ◦  *Duration* : ${media.duration}\n`
               caption += `   ◦  *Quality* : ${media.quality}\n\n`
               caption += global.footer

               const icon = setting.icon
                  ? Utils.isUrl(setting.icon)
                     ? setting.icon
                     : Buffer.from(setting.icon, 'base64')
                  : null

               if (!isVideo) {
                  await client.sendMessageModify(m.chat, caption, m, {
                     largeThumb: true,
                     type: 'preview-link',
                     thumbnail: thumb,
                     icon
                  })
               }

               const filename = sanitizeFilename(media.filename, isVideo ? 'video.mp4' : 'audio.m4a')
               const sendFile = client.sendFile.bind(client) as SendFileWithQuotedOptions
               await sendFile(
                  m.chat,
                  media.url,
                  filename,
                  isVideo ? caption : '',
                  m,
                  {
                     document: !isVideo,
                     APIC: thumb
                  },
                  jpeg ? { jpegThumbnail: jpeg } : undefined
               )
               limitter()
               return
            }

            if (Utils.isUrl(text.trim())) {
               return client.reply(m.chat, '❌ This command only accepts query keywords, not a URL.', m)
            }

            await client.sendReact(m.chat, '🕒', m.key)
            let vids = await searchVideos(text.trim()).catch(() => [])
            if (!vids.length) {
               const fallback = await fallbackSearch(text.trim()).catch(() => null)
               vids = (fallback?.all ?? [])
                  .filter((v) => Boolean(v.timestamp))
                  .map((v) => ({
                     videoId: v.videoId || '',
                     url: v.url,
                     title: v.title,
                     duration: v.timestamp || '-',
                     thumbnail: null,
                     views: v.views || 0,
                     author: '-'
                  }))
            }
            if (!vids.length) return client.reply(m.chat, global.status.fail, m)

            ytsSessions.set(
               m.sender,
               vids.map((v) => v.url)
            )

            let listText = `To get audio use *${isPrefix}mp3 number* and video use *${isPrefix}mp4 number*\n*Example* : ${isPrefix}mp4 1\n\n`
            vids.forEach((v, i) => {
               listText += `*${i + 1}*. ${v.title}\n◦ *Duration* : ${v.duration}\n◦ *Views* : ${Utils.h2k(v.views || 0)}\n◦ *Link* : ${v.url}\n\n`
            })

            await client.reply(m.chat, truncateOutput(listText + global.footer), m)
            limitter()
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      error: false,
      limit: true,
      restrict: true
   }
}

export const run: PluginDefinition = createYtsPlugin()
