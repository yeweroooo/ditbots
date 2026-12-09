import type { PluginDefinition } from '../../../types/bot.js'

interface IgStoryItem {
   url: string
   type?: string
}

const IG_STORY_REGEX = /instagram\.com\/stories\//i

export const run: PluginDefinition = {
   regex: /^(?:https?:\/\/)?(?:www\.)?(?:instagram\.com\/)(?:stories\/)(?:\S+)?$/i,
   async: async (m, { client, body, Utils, limitter }) => {
      try {
         const bodyLinks = body ? Utils.generateLink(body) : null
         const rawText = bodyLinks?.some((v) => IG_STORY_REGEX.test(v))
            ? body
            : m.quoted?.text || body || ''
         const extract = rawText ? Utils.generateLink(rawText) : null
         if (!extract) return

         const links = extract.filter((v) => IG_STORY_REGEX.test(v))
         if (!links.length) return

         await client.sendReact(m.chat, '🕒', m.key)
         const old = Date.now()
         Utils.hitstat('igs', m.sender)

         for (const link of links) {
            const json = await Api.neoxr<IgStoryItem[]>('/ig', { url: link })
            if (!json.status) {
               const segment = link.split('/')[4]
               const username = segment ? `@${segment}` : 'story'
               return await client.reply(m.chat, `❌ Failed to fetch story : [ ${username} ]`, m)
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
