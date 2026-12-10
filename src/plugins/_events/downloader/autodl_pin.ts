import { fetchSiputzxPinterestMedia, type SiputzxMediaItem } from '../../../lib/siputzx.js'
import type { PluginDefinition } from '../../../types/bot.js'

export interface AutoDlPinPluginDeps {
   fetchMedia: (url: string) => Promise<SiputzxMediaItem[]>
}

const PIN_REGEX = /pin(?:terest)?(?:\.it|\.com)/i

export function createAutoDlPinPlugin(deps: Partial<AutoDlPinPluginDeps> = {}): PluginDefinition {
   const fetchMedia = deps.fetchMedia ?? ((url: string) => fetchSiputzxPinterestMedia(url))

   return {
      regex: PIN_REGEX,
      async: async (m, { client, body, Utils, limitter }) => {
         try {
            const extract = body ? Utils.generateLink(body) : null
            if (!extract) return

            const links = extract.filter((v) => PIN_REGEX.test(v))
            if (!links.length) return

            await client.sendReact(m.chat, '🕒', m.key)
            const old = Date.now()
            Utils.hitstat('pin', m.sender)

            let delivered = false
            for (const link of links) {
               const items = await fetchMedia(link)
               if (!items.length) {
                  await client.reply(m.chat, global.status.fail, m)
                  continue
               }

               if (items.length === 1) {
                  await client.sendFile(m.chat, items[0].url, '', `🍟 *Fetching* : ${Date.now() - old} ms`, m)
               } else {
                  const files = items.map((v, i) => ({
                     url: v.url,
                     type: v.type,
                     caption: i === 0 ? `🍟 *Fetching* : ${Date.now() - old} ms` : ''
                  }))
                  await client.sendAlbumMessage(m.chat, files, m)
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

export const run: PluginDefinition = createAutoDlPinPlugin()
