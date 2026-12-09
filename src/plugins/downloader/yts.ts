import { BoundedTtlMap } from '../../lib/cache.js'
import { truncateOutput } from '../../lib/security.js'
import type { PluginDefinition, ZapoMessage } from '../../types/bot.js'

interface YtSearchVideo {
   url: string
   title: string
   timestamp?: string
   views?: number
}

interface YtSearchResponse {
   all?: YtSearchVideo[]
}

interface YoutubeMediaData {
   size?: string
   quality?: string
   url?: string
   filename?: string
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

async function searchYoutube(query: string): Promise<YtSearchResponse> {
   const mod = (await import(YT_SEARCH_MODULE)) as { default?: YtSearchFn } | YtSearchFn
   const fn = typeof mod === 'function' ? mod : mod.default
   if (typeof fn !== 'function') {
      throw new Error('yt-search module did not export a callable search function.')
   }
   return fn(query)
}

export const run: PluginDefinition = {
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
            const isVideo = command === 'mp4'

            let json = isVideo
               ? await Api.neoxr<YoutubeMediaData>('/youtube', { url, type: 'video', quality: '720p' }).catch(
                    () => null
                 )
               : await Api.neoxr<YoutubeMediaData>('/youtube', { url, type: 'audio', quality: '128kbps' }).catch(
                    () => null
                 )

            if (isVideo && !json?.status) {
               json = await Api.neoxr<YoutubeMediaData>('/youtube', { url, type: 'video', quality: '480p' }).catch(
                  () => null
               )
            }

            if (!json?.status || !json.data?.url) {
               return client.reply(m.chat, `❌ ${json?.msg || 'An error occurred while processing the data.'}`, m)
            }

            const size = json.data.size || '0MB'
            const chSize = Utils.sizeLimit(size, users.premium ? Config.max_upload : Config.max_upload_free)
            if (chSize.oversize) {
               const isOver = users.premium
                  ? `💀 File size (${size}) exceeds the maximum limit.`
                  : `⚠️ File size (${size}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
               return client.reply(m.chat, isOver, m)
            }

            const thumbnailUrl = typeof json.thumbnail === 'string' ? json.thumbnail : ''
            const thumb = thumbnailUrl ? await Utils.fetchAsBuffer(thumbnailUrl).catch(() => null) : null
            const jpeg = thumb ? await Utils.generateImageThumbnail(thumb).catch(() => null) : null

            const title = typeof json.title === 'string' ? json.title : '-'
            const duration = typeof json.duration === 'string' ? json.duration : '-'

            let caption = `乂  *Y T - ${command.toUpperCase().split('').join(' ')}*\n\n`
            caption += `   ◦  *Title* : ${title}\n`
            caption += `   ◦  *Size* : ${size}\n`
            caption += `   ◦  *Duration* : ${duration}\n`
            caption += `   ◦  *Quality* : ${json.data.quality || '-'}\n\n`
            caption += global.footer

            const icon = setting.icon
               ? Utils.isUrl(setting.icon)
                  ? setting.icon
                  : Buffer.from(setting.icon, 'base64')
               : null

            if (command === 'mp3') {
               await client.sendMessageModify(m.chat, caption, m, {
                  largeThumb: true,
                  type: 'preview-link',
                  thumbnail: thumb,
                  icon
               })
            }

            const sendFile = client.sendFile.bind(client) as SendFileWithQuotedOptions
            await sendFile(
               m.chat,
               json.data.url,
               json.data.filename || (isVideo ? 'video.mp4' : 'audio.mp3'),
               command === 'mp4' ? caption : '',
               m,
               {
                  document: command === 'mp3',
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
         const res = await searchYoutube(text.trim()).catch(() => null)
         if (!res?.all?.length) return client.reply(m.chat, global.status.fail, m)

         const vids = res.all.filter((v) => Boolean(v.timestamp))
         if (!vids.length) return client.reply(m.chat, global.status.fail, m)

         const urls = vids.map((v) => v.url)
         ytsSessions.set(m.sender, urls)

         let listText = `To get audio use *${isPrefix}mp3 number* and video use *${isPrefix}mp4 number*\n*Example* : ${isPrefix}mp4 1\n\n`
         vids.forEach((v, i) => {
            listText += `*${i + 1}*. ${v.title}\n◦ *Duration* : ${v.timestamp ?? '-'}\n◦ *Views* : ${Utils.h2k(v.views || 0)}\n◦ *Link* : ${v.url}\n\n`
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
