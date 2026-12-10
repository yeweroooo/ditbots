import { sanitizeFilename } from '../../../lib/security.js'
import { fetchSiputzxYoutubeMedia, type SiputzxYoutubeMedia } from '../../../lib/siputzx.js'
import type { PluginDefinition } from '../../../types/bot.js'

export interface AutoDlYtPluginDeps {
   fetchMedia: (url: string, kind: 'audio' | 'video') => Promise<SiputzxYoutubeMedia | null>
}

const YOUTUBE_LINK_REGEX = /(?:youtu\.be\/|youtube\.com\/(?:watch|embed|shorts))/i

export function createAutoDlYtPlugin(deps: Partial<AutoDlYtPluginDeps> = {}): PluginDefinition {
   const fetchMedia =
      deps.fetchMedia ?? ((url: string, kind: 'audio' | 'video') => fetchSiputzxYoutubeMedia(url, kind))

   return {
      regex: /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?youtu\.?be(?:\.com)?\/?.*(?:watch|embed)?(?:.*v=|v\/|\/)([\w\-_]+)&?/i,
      async: async (m, { client, body, users, setting, Config, Utils, limitter }) => {
         try {
            const extract = body ? Utils.generateLink(body) : null
            if (!extract) return

            const links = extract.filter((v) => YOUTUBE_LINK_REGEX.test(v))
            if (!links.length) return

            await client.sendReact(m.chat, '🕒', m.key)
            Utils.hitstat('ytmp4', m.sender)

            let delivered = false
            for (const link of links) {
               const media = await fetchMedia(link, 'video')
               if (!media) {
                  await client.reply(m.chat, global.status.fail, m)
                  continue
               }

               const size = media.size || (await Utils.getSizeFromUrl(media.url).catch(() => '0 MB'))
               let caption = '乂  *Y T - M P 4*\n\n'
               caption += `   ◦  *Title* : ${media.title}\n`
               caption += `   ◦  *Size* : ${size}\n`
               caption += `   ◦  *Duration* : ${media.duration}\n`
               caption += `   ◦  *Quality* : ${media.quality}\n\n`
               caption += global.footer

               const chSize = Utils.sizeLimit(size, users.premium ? Config.max_upload : Config.max_upload_free)
               if (chSize.oversize) {
                  const isOver = users.premium
                     ? `💀 File size (${size}) exceeds the maximum limit.`
                     : `⚠️ File size (${size}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
                  await client.reply(m.chat, isOver, m)
                  continue
               }

               const isDoc = Utils.sizeLimit(size, 99).oversize
               const icon = setting.icon
                  ? Utils.isUrl(setting.icon)
                     ? setting.icon
                     : Buffer.from(setting.icon, 'base64')
                  : null

               if (isDoc && media.thumbnail) {
                  await client.sendMessageModify(m.chat, caption, m, {
                     largeThumb: true,
                     type: 'preview-link',
                     ratio: 'landscape',
                     thumbnail: await Utils.fetchAsBuffer(media.thumbnail).catch(() => Buffer.alloc(0)),
                     icon
                  })
               }

               const filename = sanitizeFilename(media.filename, 'video.mp4')
               await client.sendFile(m.chat, media.url, filename, caption, m, {
                  document: isDoc
               })
               delivered = true
            }

            if (delivered) limitter()
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      limit: true,
      download: true
   }
}

export const run: PluginDefinition = createAutoDlYtPlugin()
