import { fetchSiputzxInstagram, type SiputzxMediaItem } from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface InstagramPluginDeps {
   fetchMedia: (url: string) => Promise<SiputzxMediaItem[]>
}

export function isInstagramUrl(rawUrl: string): boolean {
   try {
      const parsed = new URL(rawUrl.trim())
      return (
         (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
         /(?:^|\.)instagram\.com$/i.test(parsed.hostname)
      )
   } catch {
      return false
   }
}

export function createInstagramPlugin(deps: Partial<InstagramPluginDeps> = {}): PluginDefinition {
   const fetchMedia = deps.fetchMedia ?? ((url: string) => fetchSiputzxInstagram(url))

   return {
      usage: ['ig'],
      hidden: ['igdl'],
      use: 'link',
      category: 'downloader',
      async: async (m, { client, args, isPrefix, command, Utils, limitter }) => {
         try {
            const [url] = args
            if (!url) {
               return client.reply(
                  m.chat,
                  Utils.example(isPrefix, command, 'https://www.instagram.com/p/CK0tLXyAzEI'),
                  m
               )
            }
            if (!isInstagramUrl(url)) return client.reply(m.chat, global.status.invalid, m)

            await client.sendReact(m.chat, '🕒', m.key)
            const old = Date.now()

            const items = await fetchMedia(Utils.igFixed ? Utils.igFixed(url) : url)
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

export const run: PluginDefinition = createInstagramPlugin()
