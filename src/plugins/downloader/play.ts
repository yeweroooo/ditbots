import type { PluginDefinition } from '../../types/bot.js'

interface PlayMediaData {
   size?: string
   quality?: string
   url?: string
   filename?: string
}

export const run: PluginDefinition = {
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
         const json = await Api.neoxr<PlayMediaData>('/play', { q: text.trim() })
         if (!json.status || !json.data?.url) {
            return client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
         }

         const title = typeof json.title === 'string' ? json.title : '-'
         const duration = typeof json.duration === 'string' ? json.duration : '-'
         const thumbnail = typeof json.thumbnail === 'string' ? json.thumbnail : ''
         const size = json.data.size || '0MB'
         const quality = json.data.quality || '-'
         const filename = json.data.filename || 'audio.mp3'

         let caption = '乂  *Y T - P L A Y*\n\n'
         caption += `   ◦  *Title* : ${title}\n`
         caption += `   ◦  *Size* : ${size}\n`
         caption += `   ◦  *Duration* : ${duration}\n`
         caption += `   ◦  *Bitrate* : ${quality}\n\n`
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

         await client.sendFile(m.chat, json.data.url, filename, '', m, {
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
