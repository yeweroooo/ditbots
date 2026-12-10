import { fetchSiputzxInstagram, type SiputzxMediaItem } from '../../../lib/siputzx.js'
import type { PluginDefinition } from '../../../types/bot.js'

export interface AutoDlIgPluginDeps {
   fetchMedia: (url: string) => Promise<SiputzxMediaItem[]>
}

const IG_POST_REGEX = /instagram\.com\/(tv|p|reel)\//i

export function createAutoDlIgPlugin(deps: Partial<AutoDlIgPluginDeps> = {}): PluginDefinition {
   const fetchMedia = deps.fetchMedia ?? ((url: string) => fetchSiputzxInstagram(url))

   return {
      regex: /^(?:https?:\/\/)?(?:www\.)?(?:instagram\.com\/)(?:tv\/|p\/|reel\/)(?:\S+)?$/i,
      async: async (m, { client, body, Utils, limitter }) => {
         try {
            const extract = body ? Utils.generateLink(body) : null
            if (!extract) return

            const links = extract.filter((v) => IG_POST_REGEX.test(Utils.igFixed ? Utils.igFixed(v) : v))
            if (!links.length) return

            await client.sendReact(m.chat, '🕒', m.key)
            const old = Date.now()
            Utils.hitstat('ig', m.sender)

            let delivered = false
            for (const link of links) {
               const items = await fetchMedia(Utils.igFixed ? Utils.igFixed(link) : link)
               if (!items.length) {
                  await client.reply(m.chat, global.status.fail, m)
                  continue
               }

               if (items.length === 1) {
                  await client.sendFile(
                     m.chat,
                     items[0].url,
                     Utils.filename(items[0].type === 'video' ? 'mp4' : 'jpg'),
                     `🍟 *Fetching* : ${Date.now() - old} ms`,
                     m
                  )
               } else {
                  await client.sendAlbumMessage(m.chat, items, m)
               }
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

export const run: PluginDefinition = createAutoDlIgPlugin()
