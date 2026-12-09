import { decode } from 'html-entities'
import { sanitizeFilename } from '../../../lib/security.js'
import type { PluginDefinition } from '../../../types/bot.js'

interface MediafireData {
   title?: string
   size?: string
   extension?: string
   mime?: string
   url?: string
}

const MEDIAFIRE_REGEX = /mediafire\.com/i

export const run: PluginDefinition = {
   regex: /^(?:https?:\/\/)?(?:www\.)?(?:mediafire\.com\/)(?:\S+)?$/i,
   async: async (m, { client, body, users, Config, Utils, limitter }) => {
      try {
         const extract = body ? Utils.generateLink(body) : null
         if (!extract) return

         const links = extract.filter((v) => MEDIAFIRE_REGEX.test(v))
         if (!links.length) return

         await client.sendReact(m.chat, '🕒', m.key)
         Utils.hitstat('mediafire', m.sender)

         for (const link of links) {
            const json = await Api.neoxr<MediafireData>('/mediafire', { url: link })
            if (!json.status) {
               return await client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
            }

            const data = json.data
            if (!data?.url) {
               return await client.reply(m.chat, global.status.fail, m)
            }

            let decodedTitle = decode(data.title || '')
            try {
               decodedTitle = decodeURIComponent(decodedTitle)
            } catch {
               // Preserve HTML-decoded title when percent-encoding is malformed.
            }
            const filename = sanitizeFilename(decodedTitle, 'file')
            const fileSize = data.size || '0 MB'

            let caption = `◦  *Name* : ${filename}\n`
            caption += `◦  *Size* : ${fileSize}\n`
            caption += `◦  *Extension* : ${data.extension || '-'}\n`
            caption += `◦  *Mime* : ${data.mime || '-'}`

            const chSize = Utils.sizeLimit(fileSize, users.premium ? Config.max_upload : Config.max_upload_free)
            if (chSize.oversize) {
               const isOver = users.premium
                  ? `💀 File size (${fileSize}) exceeds the maximum limit.`
                  : `⚠️ File size (${fileSize}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
               return await client.reply(m.chat, isOver, m)
            }

            await client.sendFile(m.chat, data.url, filename, caption, m)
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
