import { short } from '@neoxr/helper'
import type { PluginDefinition } from '../../types/bot.js'

interface FbMediaItem {
   url: string
   type?: string
}

interface FbResponse {
   media?: FbMediaItem[]
}

function isFacebookUrl(rawUrl: string): boolean {
   try {
      const parsed = new URL(rawUrl.trim())
      return (
         (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
         /(?:^|\.)(?:facebook\.com|fb\.watch|fb\.com)$/i.test(parsed.hostname)
      )
   } catch {
      return false
   }
}

export const run: PluginDefinition = {
   usage: ['fb'],
   hidden: ['fbdl', 'fbvid'],
   use: 'link',
   category: 'downloader',
   async: async (m, { client, args, isPrefix, command, users, Config, Utils, limitter }) => {
      try {
         const [url] = args
         if (!url) {
            return client.reply(m.chat, Utils.example(isPrefix, command, 'https://fb.watch/7B5KBCgdO3'), m)
         }
         if (!isFacebookUrl(url)) return client.reply(m.chat, global.status.invalid, m)

         await client.sendReact(m.chat, '🕒', m.key)

         const json = await Api.neoxr<FbResponse>('/fb', { url })
         if (!json.status) {
            return client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
         }

         const medias = json.data?.media ?? []
         if (!medias.length) return client.reply(m.chat, global.status.fail, m)

         if (medias.length > 1) {
            const album = medias.map((v) => ({
               url: v.url,
               type: v.type
            }))
            await client.sendAlbumMessage(m.chat, album, m)
            limitter()
            return
         }

         const [media] = medias
         const size = await Utils.getSizeFromUrl(media.url)
         const chSize = Utils.sizeLimit(size, users.premium ? Config.max_upload : Config.max_upload_free)

         if (chSize.oversize) {
            const shortRes = await short(media.url)
            const shortUrl = shortRes?.data?.url || media.url
            const isOver = users.premium
               ? `💀 File size (${size}) exceeds the maximum limit, download it by yourself via this link : ${shortUrl}`
               : `⚠️ File size (${size}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
            return client.reply(m.chat, isOver, m)
         }

         await client.sendFile(m.chat, media.url, '', '', m, {
            document: parseFloat(size) > 99
         })
         limitter()
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
