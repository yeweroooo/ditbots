import { short } from '@neoxr/helper'
import type { PluginDefinition } from '../../../types/bot.js'

interface FbMediaItem {
   quality?: string
   response?: number | string
   url: string
   type?: string
}

type FbApiData = FbMediaItem[] | { media?: FbMediaItem[] }

const FB_REGEX = /(facebook\.com|fb\.watch)/i

export const run: PluginDefinition = {
   regex: FB_REGEX,
   async: async (m, { client, body, users, Config, Utils, limitter }) => {
      try {
         const extract = body ? Utils.generateLink(body) : null
         if (!extract) return

         const links = extract.filter((v) => FB_REGEX.test(v))
         if (!links.length) return

         await client.sendReact(m.chat, '🕒', m.key)
         Utils.hitstat('fb', m.sender)

         for (const link of links) {
            const json = await Api.neoxr<FbApiData>('/fb', {
               url: Utils.ttFixed ? Utils.ttFixed(link) : link
            })
            if (!json.status) {
               return await client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
            }

            let result: FbMediaItem | undefined
            if (Array.isArray(json.data)) {
               result =
                  json.data.find((v) => v.quality === 'HD' && Number(v.response) === 200) ||
                  json.data.find((v) => v.quality === 'SD' && Number(v.response) === 200)
            } else {
               const medias = json.data?.media ?? []
               if (medias.length > 1) {
                  await client.sendAlbumMessage(
                     m.chat,
                     medias.map((v) => ({ url: v.url, type: v.type })),
                     m
                  )
                  continue
               }
               result = medias[0]
            }

            if (!result?.url) {
               return await client.reply(m.chat, global.status.fail, m)
            }

            const size = await Utils.getSizeFromUrl(result.url)
            const chSize = Utils.sizeLimit(size, users.premium ? Config.max_upload : Config.max_upload_free)

            if (chSize.oversize) {
               const shortRes = await short(result.url)
               const shortUrl = shortRes.data?.url || result.url
               const isOver = users.premium
                  ? `💀 File size (${size}) exceeds the maximum limit, download it by yourself via this link : ${shortUrl}`
                  : `⚠️ File size (${size}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
               return await client.reply(m.chat, isOver, m)
            }

            const caption = result.quality ? `◦ *Quality* : ${result.quality}` : ''
            await client.sendFile(m.chat, result.url, Utils.filename('mp4'), caption, m, {
               document: parseFloat(size) > 99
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
