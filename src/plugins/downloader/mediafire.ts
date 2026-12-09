import { decode } from 'html-entities'
import { sanitizeFilename } from '../../lib/security.js'
import type { PluginDefinition } from '../../types/bot.js'

interface MediafireData {
   title?: string
   size?: string
   extension?: string
   mime?: string
   url?: string
}

function isMediafireUrl(rawUrl: string): boolean {
   try {
      const parsed = new URL(rawUrl.trim())
      return (
         (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
         /(?:^|\.)mediafire\.com$/i.test(parsed.hostname)
      )
   } catch {
      return false
   }
}

function safeDecodeFilename(rawTitle: string): string {
   const htmlDecoded = decode(rawTitle)
   try {
      return sanitizeFilename(decodeURIComponent(htmlDecoded), 'file')
   } catch {
      return sanitizeFilename(htmlDecoded, 'file')
   }
}

export const run: PluginDefinition = {
   usage: ['mediafire'],
   hidden: ['mf'],
   use: 'link',
   category: 'downloader',
   async: async (m, { client, args, isPrefix, command, users, Config, Utils, limitter }) => {
      try {
         const [url] = args
         if (!url) {
            return client.reply(
               m.chat,
               Utils.example(
                  isPrefix,
                  command,
                  'https://www.mediafire.com/file/1fqjqg7e8e2v3ao/YOWA.v8.87_By.SamMods.apk/file'
               ),
               m
            )
         }
         if (!isMediafireUrl(url)) return client.reply(m.chat, global.status.invalid, m)

         await client.sendReact(m.chat, '🕒', m.key)
         const json = await Api.neoxr<MediafireData>('/mediafire', { url })
         if (!json.status || !json.data?.url) {
            return client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
         }

         const filename = safeDecodeFilename(json.data.title || 'file')
         const size = json.data.size || '0MB'
         let caption = `◦ *Name* : ${filename}\n`
         caption += `◦ *Size* : ${size}\n`
         caption += `◦ *Extension* : ${json.data.extension || '-'}\n`
         caption += `◦ *Mime* : ${json.data.mime || '-'}`

         const chSize = Utils.sizeLimit(size, users.premium ? Config.max_upload : Config.max_upload_free)
         if (chSize.oversize) {
            const isOver = users.premium
               ? `💀 File size (${size}) exceeds the maximum limit.`
               : `⚠️ File size (${size}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`
            return client.reply(m.chat, isOver, m)
         }

         await client.sendFile(m.chat, json.data.url, filename, caption, m)
         limitter()
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
