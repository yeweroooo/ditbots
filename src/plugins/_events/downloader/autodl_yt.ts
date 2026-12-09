import { sanitizeFilename } from '../../../lib/security.js'
import type { PluginDefinition } from '../../../types/bot.js'

interface YoutubeMediaData {
   url?: string
   filename?: string
   size?: string
   quality?: string
}

interface YoutubeTopLevelFields {
   title?: string
   duration?: string
   thumbnail?: string
}

const YOUTUBE_LINK_REGEX = /(?:youtu\.be\/|youtube\.com\/(?:watch|embed|shorts))/i

export const run: PluginDefinition = {
   regex: /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?youtu\.?be(?:\.com)?\/?.*(?:watch|embed)?(?:.*v=|v\/|\/)([\w\-_]+)&?/i,
   async: async (m, { client, body, users, setting, Config, Utils, limitter }) => {
      try {
         const extract = body ? Utils.generateLink(body) : null
         if (!extract) return

         const links = extract.filter((v) => YOUTUBE_LINK_REGEX.test(v))
         if (!links.length) return

         await client.sendReact(m.chat, '🕒', m.key)
         Utils.hitstat('ytmp4', m.sender)

         for (const link of links) {
            let json = await Api.neoxr<YoutubeMediaData>('/youtube', {
               url: link,
               type: 'video',
               quality: '720p'
            })

            if (!json.status) {
               json = await Api.neoxr<YoutubeMediaData>('/youtube', {
                  url: link,
                  type: 'video',
                  quality: '480p'
               })
            }

            if (!json.status) {
               return await client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
            }

            const meta = json as typeof json & YoutubeTopLevelFields
            const data = meta.data
            if (!data?.url) {
               return await client.reply(m.chat, global.status.fail, m)
            }

            const size = data.size || '0 MB'
            let caption = '乂  *Y T - M P 4*\n\n'
            caption += `   ◦  *Title* : ${meta.title || '-'}\n`
            caption += `   ◦  *Size* : ${size}\n`
            caption += `   ◦  *Duration* : ${meta.duration || '-'}\n`
            caption += `   ◦  *Quality* : ${data.quality || '-'}\n\n`
            caption += global.footer

            const chSize = Utils.sizeLimit(size, users.premium ? Config.max_upload : Config.max_upload_free)
            if (chSize.oversize) {
               const isOver = users.premium
                  ? `💀 File size (${size}) exceeds the maximum limit.`
                  : `⚠️ File size (${size}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
               return await client.reply(m.chat, isOver, m)
            }

            const isDoc = /gb/i.test(size) || (!/kb|b\b/i.test(size) && parseFloat(size) > 99)
            const icon = setting.icon
               ? Utils.isUrl(setting.icon)
                  ? setting.icon
                  : Buffer.from(setting.icon, 'base64')
               : null

            if (isDoc && meta.thumbnail) {
               await client.sendMessageModify(m.chat, caption, m, {
                  largeThumb: true,
                  type: 'preview-link',
                  ratio: 'landscape',
                  thumbnail: await Utils.fetchAsBuffer(meta.thumbnail),
                  icon
               })
            }

            const filename = sanitizeFilename(data.filename || 'video.mp4', 'video.mp4')
            await client.sendFile(m.chat, data.url, filename, caption, m, {
               document: isDoc
            })
         }

         limitter()
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   limit: true,
   download: true
}
