import { fetchSiputzxTiktok, type SiputzxTiktokMedia } from '../../../lib/siputzx.js'
import type { PluginDefinition } from '../../../types/bot.js'

export interface AutoDlTiktokPluginDeps {
   fetchTiktok: (url: string) => Promise<SiputzxTiktokMedia | null>
}

const TIKTOK_LINK_REGEX = /(?:tiktok\.com\/|(?:www\.)?tt\.site\/t\/)/i

export function createAutoDlTiktokPlugin(
   deps: Partial<AutoDlTiktokPluginDeps> = {}
): PluginDefinition {
   const fetchTiktok = deps.fetchTiktok ?? ((url: string) => fetchSiputzxTiktok(url))

   return {
      regex: /^(?:https?:\/\/)?(?:(?:www\.|vt\.|vm\.|t\.)?tiktok\.com|(?:www\.)?tt\.site)\/(?:\S+)?$/i,
      async: async (m, { client, body, Utils, limitter }) => {
         try {
            const extract = body ? Utils.generateLink(body) : null
            if (!extract) return

            const links = extract.filter(
               (v) => TIKTOK_LINK_REGEX.test(Utils.ttFixed ? Utils.ttFixed(v) : v) && !/tiktoklite/i.test(v)
            )
            if (!links.length) return

            await client.sendReact(m.chat, '🕒', m.key)
            const old = Date.now()
            Utils.hitstat('tiktok', m.sender)

            let delivered = false
            for (const link of links) {
               const data = await fetchTiktok(link)
               if (!data) {
                  await client.reply(m.chat, global.status.fail, m)
                  continue
               }

               if (data.video) {
                  await client.sendFile(
                     m.chat,
                     data.video,
                     'video.mp4',
                     `🍟 *Fetching* : ${Date.now() - old} ms`,
                     m
                  )
                  delivered = true
               } else if (data.photos.length) {
                  const files = data.photos.map((v, i) => ({
                     url: v,
                     type: 'image',
                     caption: i === 0 ? `🍟 *Fetching* : ${Date.now() - old} ms` : ''
                  }))
                  await client.sendAlbumMessage(m.chat, files, m)
                  delivered = true
               }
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

export const run: PluginDefinition = createAutoDlTiktokPlugin()
