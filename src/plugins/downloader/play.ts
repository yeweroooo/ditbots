import { sanitizeFilename } from '../../lib/security.js'
import {
   fetchSiputzxYoutubeMedia,
   searchSiputzxYoutube,
   type SiputzxYoutubeMedia,
   type SiputzxYoutubeSearchItem
} from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface PlayPluginDeps {
   searchVideos: (query: string) => Promise<SiputzxYoutubeSearchItem[]>
   fetchMedia: (url: string, kind: 'audio' | 'video') => Promise<SiputzxYoutubeMedia | null>
}

export function createPlayPlugin(deps: Partial<PlayPluginDeps> = {}): PluginDefinition {
   const searchVideos = deps.searchVideos ?? ((query: string) => searchSiputzxYoutube(query))
   const fetchMedia =
      deps.fetchMedia ?? ((url: string, kind: 'audio' | 'video') => fetchSiputzxYoutubeMedia(url, kind))

   return {
      usage: ['play'],
      use: 'query',
      category: 'downloader',
      async: async (m, { client, text, isPrefix, command, users, setting, Config, limitter, Utils }) => {
         try {
            if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'lathi'), m)
            if (Utils.isUrl(text.trim())) {
               return client.reply(m.chat, '❌ This command only accepts query keywords, not a URL.', m)
            }

            await client.sendReact(m.chat, '🕒', m.key)
            const results = await searchVideos(text.trim())
            const topResult = results[0]
            if (!topResult) {
               return client.reply(m.chat, global.status.fail, m)
            }

            const media = await fetchMedia(topResult.url, 'audio')
            if (!media) {
               return client.reply(m.chat, global.status.fail, m)
            }

            const title = media.title !== 'YouTube Audio' ? media.title : topResult.title
            const duration = media.duration !== '-' ? media.duration : topResult.duration
            const thumbnail = media.thumbnail ?? topResult.thumbnail ?? ''
            const size = media.size || (await Utils.getSizeFromUrl(media.url).catch(() => '0 MB'))
            const filename = sanitizeFilename(media.filename || `${title}.m4a`, 'audio.m4a')

            let caption = '乂  *Y T - P L A Y*\n\n'
            caption += `   ◦  *Title* : ${title}\n`
            caption += `   ◦  *Size* : ${size}\n`
            caption += `   ◦  *Duration* : ${duration}\n`
            caption += `   ◦  *Bitrate* : ${media.quality}\n\n`
            caption += global.footer

            const chSize = Utils.sizeLimit(size, users.premium ? Config.max_upload : Config.max_upload_free)
            if (chSize.oversize) {
               const isOver = users.premium
                  ? `💀 File size (${size}) exceeds the maximum limit.`
                  : `⚠️ File size (${size}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
               return client.reply(m.chat, isOver, m)
            }

            const icon = setting.icon
               ? Utils.isUrl(setting.icon)
                  ? setting.icon
                  : Buffer.from(setting.icon, 'base64')
               : null

            await client.sendMessageModify(m.chat, caption, m, {
               largeThumb: true,
               type: 'preview-link',
               ratio: 'landscape',
               thumbnail,
               icon
            })

            await client.sendFile(m.chat, media.url, filename, '', m, {
               document: true
            })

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

export const run: PluginDefinition = createPlayPlugin()
