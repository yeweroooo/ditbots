import { fetchSiputzxPinterestMedia, type SiputzxMediaItem } from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface PinPluginDeps {
   fetchMedia: (url: string) => Promise<SiputzxMediaItem[]>
}

export function isPinterestUrl(rawUrl: string): boolean {
   try {
      const parsed = new URL(rawUrl.trim())
      return (
         (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
         /(?:^|\.)(?:pinterest\.[a-z.]+|pin\.it)$/i.test(parsed.hostname)
      )
   } catch {
      return false
   }
}

export function createPinPlugin(deps: Partial<PinPluginDeps> = {}): PluginDefinition {
   const fetchMedia = deps.fetchMedia ?? ((url: string) => fetchSiputzxPinterestMedia(url))

   return {
      usage: ['pin'],
      use: 'link',
      category: 'downloader',
      async: async (m, { client, args, isPrefix, command, Utils, limitter }) => {
         try {
            const [url] = args
            if (!url) return client.reply(m.chat, Utils.example(isPrefix, command, 'https://pin.it/6oMTJmFiq'), m)
            if (!isPinterestUrl(url)) return client.reply(m.chat, global.status.invalid, m)

            await client.sendReact(m.chat, '🕒', m.key)
            const old = Date.now()

            const items = await fetchMedia(url)
            if (!items.length) {
               return client.reply(m.chat, '❌ No media found.', m)
            }

            if (items.length === 1) {
               await client.sendFile(m.chat, items[0].url, '', `🍟 *Fetching* : ${Date.now() - old} ms`, m)
               limitter()
               return
            }

            const files = items.map((v, i) => ({
               url: v.url,
               type: v.type,
               caption: i === 0 ? `🍟 *Fetching* : ${Date.now() - old} ms` : ''
            }))

            await client.sendAlbumMessage(m.chat, files, m)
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

export const run: PluginDefinition = createPinPlugin()
