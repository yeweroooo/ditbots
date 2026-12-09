import type { PluginDefinition } from '../../../types/bot.js'

interface PinMediaItem {
   url: string
   type?: string
}

const PIN_REGEX = /pin(?:terest)?(?:\.it|\.com)/i

export const run: PluginDefinition = {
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

         for (const link of links) {
            const json = await Api.neoxr<PinMediaItem[]>('/pin', { url: link })
            if (!json.status) {
               return await client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
            }

            const items = json.data ?? []
            if (!items.length) {
               return await client.reply(m.chat, global.status.fail, m)
            }

            if (items.length === 1) {
               await client.sendFile(m.chat, items[0].url, '', `🍟 *Fetching* : ${Date.now() - old} ms`, m)
            } else {
               const files = items.map((v, i) => ({
                  url: v.url,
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
