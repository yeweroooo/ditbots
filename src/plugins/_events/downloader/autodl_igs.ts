import { fetchMirrorInstagramStory } from '../../../lib/mirrors.js'
import type { SiputzxMediaItem } from '../../../lib/siputzx.js'
import type { PluginDefinition } from '../../../types/bot.js'

export interface AutoDlIgsPluginDeps {
   fetchStory: (url: string) => Promise<SiputzxMediaItem[]>
}

const IG_STORY_REGEX = /instagram\.com\/stories\//i

export function createAutoDlIgsPlugin(deps: Partial<AutoDlIgsPluginDeps> = {}): PluginDefinition {
   const fetchStory = deps.fetchStory ?? ((url: string) => fetchMirrorInstagramStory(url))

   return {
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

            let delivered = false
            for (const link of links) {
               const items = await fetchStory(link)
               if (!items.length) {
                  const segment = link.split('/')[4]
                  const username = segment ? `@${segment}` : 'story'
                  await client.reply(m.chat, `❌ Failed to fetch story : [ ${username} ]`, m)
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

export const run: PluginDefinition = createAutoDlIgsPlugin()
