import type { PluginDefinition } from '../../../types/bot.js'

interface IgMediaItem {
   url: string
   type?: string
}

const IG_POST_REGEX = /instagram\.com\/(tv|p|reel)\//i

export const run: PluginDefinition = {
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

         for (const link of links) {
            const json = await Api.neoxr<IgMediaItem[]>('/ig', {
               url: Utils.igFixed ? Utils.igFixed(link) : link
            })
            if (!json.status) {
               return await client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
            }

            const items = json.data ?? []
            if (!items.length) {
               return await client.reply(m.chat, global.status.fail, m)
            }

            const files = items.map((v) => ({
               url: v.url,
               type: v.type === 'mp4' ? 'video' : 'image'
            }))

            if (files.length === 1) {
               limitter()
               return await client.sendFile(
                  m.chat,
                  files[0].url,
                  Utils.filename(files[0].type === 'video' ? 'mp4' : 'jpg'),
                  `🍟 *Fetching* : ${Date.now() - old} ms`,
                  m
               )
            }

            await client.sendAlbumMessage(m.chat, files, m)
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
