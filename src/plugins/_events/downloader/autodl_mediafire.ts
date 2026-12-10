import { fetchMirrorMediafire, type MirrorMediafireData } from '../../../lib/mirrors.js'
import { isMediafireUrl, safeDecodeFilename } from '../../downloader/mediafire.js'
import type { PluginDefinition } from '../../../types/bot.js'

export interface AutoDlMediafirePluginDeps {
   fetchMedia: (url: string) => Promise<MirrorMediafireData | null>
}

const MEDIAFIRE_REGEX = /mediafire\.com/i
const MAX_AUTODL_LINKS = 3

export function createAutoDlMediafirePlugin(
   deps: Partial<AutoDlMediafirePluginDeps> = {}
): PluginDefinition {
   const fetchMedia = deps.fetchMedia ?? ((url: string) => fetchMirrorMediafire(url))

   return {
      regex: /^(?:https?:\/\/)?(?:www\.)?(?:mediafire\.com\/)(?:\S+)?$/i,
      async: async (m, { client, body, users, Config, Utils, limitter }) => {
         try {
            const extract = body ? Utils.generateLink(body) : null
            if (!extract) return

            const seen = new Set<string>()
            const links: string[] = []
            for (const raw of extract) {
               const trimmed = raw.trim()
               if (!MEDIAFIRE_REGEX.test(trimmed) || !isMediafireUrl(trimmed) || seen.has(trimmed)) continue
               seen.add(trimmed)
               links.push(trimmed)
               if (links.length >= MAX_AUTODL_LINKS) break
            }
            if (!links.length) return

            await client.sendReact(m.chat, '🕒', m.key)
            Utils.hitstat('mediafire', m.sender)

            let delivered = false
            for (const link of links) {
               const data = await fetchMedia(link)
               if (!data) {
                  await client.reply(m.chat, global.status.fail, m)
                  continue
               }

               const filename = safeDecodeFilename(data.title || 'file')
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
                  await client.reply(m.chat, isOver, m)
                  continue
               }

               await client.sendFile(m.chat, data.url, filename, caption, m)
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

export const run: PluginDefinition = createAutoDlMediafirePlugin()
