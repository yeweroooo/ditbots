import { fetchMirrorInstagramStory } from '../../lib/mirrors.js'
import type { SiputzxMediaItem } from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface IgsPluginDeps {
   fetchStory: (url: string) => Promise<SiputzxMediaItem[]>
}

export function isInstagramStoryUrl(rawUrl: string): boolean {
   try {
      const parsed = new URL(rawUrl.trim())
      return (
         (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
         /(?:^|\.)instagram\.com$/i.test(parsed.hostname) &&
         /\/stories\//i.test(parsed.pathname)
      )
   } catch {
      return false
   }
}

export function createIgsPlugin(deps: Partial<IgsPluginDeps> = {}): PluginDefinition {
   const fetchStory = deps.fetchStory ?? ((url: string) => fetchMirrorInstagramStory(url))

   return {
      usage: ['igs'],
      hidden: ['igstory'],
      use: 'link',
      category: 'downloader',
      async: async (m, { client, args, isPrefix, command, Utils, limitter }) => {
         try {
            const [url] = args
            if (!url) {
               return client.reply(
                  m.chat,
                  Utils.example(
                     isPrefix,
                     command,
                     'https://instagram.com/stories/pandusjahrir/3064777897102858938?igshid=MDJmNzVkMjY='
                  ),
                  m
               )
            }
            if (!isInstagramStoryUrl(url)) return client.reply(m.chat, global.status.invalid, m)

            await client.sendReact(m.chat, '🕒', m.key)
            const old = Date.now()

            const items = await fetchStory(url)
            if (!items.length) {
               return client.reply(m.chat, global.status.fail, m)
            }

            if (items.length === 1) {
               await client.sendFile(
                  m.chat,
                  items[0].url,
                  Utils.filename(items[0].type === 'video' ? 'mp4' : 'jpg'),
                  `🍟 *Fetching* : ${Date.now() - old} ms`,
                  m
               )
               limitter()
               return
            }

            await client.sendAlbumMessage(m.chat, items, m)
            limitter()
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      error: false,
      limit: true
   }
}

export const run: PluginDefinition = createIgsPlugin()
