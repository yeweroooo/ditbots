import type { PluginDefinition } from '../../../types/bot.js'

interface TiktokData {
   video?: string
   photo?: string[]
}

const TIKTOK_LINK_REGEX = /(?:tiktok\.com\/|(?:www\.)?tt\.site\/t\/)/i

export const run: PluginDefinition = {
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

         for (const link of links) {
            const json = await Api.neoxr<TiktokData>('/tiktok', { url: link })
            if (!json.status) {
               return await client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
            }

            if (json.data?.video) {
               await client.sendFile(
                  m.chat,
                  json.data.video,
                  'video.mp4',
                  `🍟 *Fetching* : ${Date.now() - old} ms`,
                  m
               )
            } else if (json.data?.photo?.length) {
               const files = json.data.photo.map((v, i) => ({
                  url: v,
                  type: 'image',
                  caption: i === 0 ? `🍟 *Fetching* : ${Date.now() - old} ms` : ''
               }))
               await client.sendAlbumMessage(m.chat, files, m)
            }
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
