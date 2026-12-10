import { sanitizeFilename } from '../../lib/security.js'
import { fetchSiputzxYoutubeMedia, type SiputzxYoutubeMedia } from '../../lib/siputzx.js'
import type { PluginDefinition, ZapoMessage } from '../../types/bot.js'

export interface YoutubePluginDeps {
   fetchMedia: (url: string, kind: 'audio' | 'video') => Promise<SiputzxYoutubeMedia | null>
}

type SendFileWithQuotedOptions = (
   jid: string,
   file: Buffer | string,
   filename?: string,
   caption?: string,
   quoted?: ZapoMessage | null,
   options?: Record<string, unknown>,
   quotedOptions?: Record<string, unknown>
) => Promise<unknown>

export function isYoutubeUrl(rawUrl: string): boolean {
   try {
      const parsed = new URL(rawUrl.trim())
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
      if (/^(?:www\.)?youtu\.be$/i.test(parsed.hostname)) return parsed.pathname.length > 1
      if (/(?:^|\.)youtube\.com$/i.test(parsed.hostname)) {
         return /^\/(?:watch|embed|shorts|live)/i.test(parsed.pathname)
      }
      return false
   } catch {
      return false
   }
}

export function createYoutubePlugin(deps: Partial<YoutubePluginDeps> = {}): PluginDefinition {
   const fetchMedia =
      deps.fetchMedia ?? ((url: string, kind: 'audio' | 'video') => fetchSiputzxYoutubeMedia(url, kind))

   return {
      usage: ['ytmp3', 'ytmp4'],
      hidden: ['yta', 'ytv'],
      use: 'link',
      category: 'downloader',
      async: async (m, { client, args, isPrefix, command, users, setting, Config, Utils, limitter }) => {
         try {
            const [url] = args
            if (!url) return client.reply(m.chat, Utils.example(isPrefix, command, 'https://youtu.be/zaRFmdtLhQ8'), m)
            if (!isYoutubeUrl(url)) return client.reply(m.chat, global.status.invalid, m)

            await client.sendReact(m.chat, '🕒', m.key)
            const isAudio = /yt?(a|mp3)/i.test(command)

            const media = await fetchMedia(url, isAudio ? 'audio' : 'video')
            if (!media) {
               return client.reply(m.chat, global.status.fail, m)
            }

            const size = media.size || (await Utils.getSizeFromUrl(media.url).catch(() => '0 MB'))
            const filename = sanitizeFilename(media.filename, isAudio ? 'audio.m4a' : 'video.mp4')

            let caption = `乂  *${isAudio ? 'Y T - P L A Y' : 'Y T - M P 4'}*\n\n`
            caption += `   ◦  *Title* : ${media.title}\n`
            caption += `   ◦  *Size* : ${size}\n`
            caption += `   ◦  *Duration* : ${media.duration}\n`
            caption += `   ◦  *${isAudio ? 'Bitrate' : 'Quality'}* : ${media.quality}\n\n`
            caption += global.footer

            const chSize = Utils.sizeLimit(size, users.premium ? Config.max_upload : Config.max_upload_free)
            if (chSize.oversize) {
               const isOver = users.premium
                  ? `💀 File size (${size}) exceeds the maximum limit.`
                  : `⚠️ File size (${size}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
               return client.reply(m.chat, isOver, m)
            }

            const isDoc = Utils.sizeLimit(size, 99).oversize
            const icon = setting.icon
               ? Utils.isUrl(setting.icon)
                  ? setting.icon
                  : Buffer.from(setting.icon, 'base64')
               : null

            if (isAudio) {
               const thumb = media.thumbnail
                  ? await Utils.fetchAsBuffer(media.thumbnail).catch(() => Buffer.alloc(0))
                  : Buffer.alloc(0)
               const jpegThumb = thumb.length > 0 ? await Utils.generateImageThumbnail(thumb).catch(() => undefined) : undefined

               await client.sendMessageModify(m.chat, caption, m, {
                  largeThumb: true,
                  type: 'preview-link',
                  thumbnail: thumb,
                  icon
               })

               const sendFile = client.sendFile.bind(client) as SendFileWithQuotedOptions
               await sendFile(
                  m.chat,
                  media.url,
                  filename,
                  '',
                  m,
                  {
                     document: true,
                     APIC: thumb
                  },
                  jpegThumb ? { jpegThumbnail: jpegThumb } : undefined
               )
            } else {
               if (isDoc) {
                  const thumb = media.thumbnail
                     ? await Utils.fetchAsBuffer(media.thumbnail).catch(() => Buffer.alloc(0))
                     : Buffer.alloc(0)
                  await client.sendMessageModify(m.chat, caption, m, {
                     largeThumb: true,
                     type: 'preview-link',
                     thumbnail: thumb,
                     icon
                  })
               }

               await client.sendFile(m.chat, media.url, filename, caption, m, {
                  document: isDoc
               })
            }
            limitter()
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      error: false,
      limit: true
   }
}

export const run: PluginDefinition = createYoutubePlugin()
