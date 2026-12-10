import { fetchSiputzxThreads, type SiputzxMediaItem } from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface ThreadsPluginDeps {
   fetchMedia: (url: string) => Promise<SiputzxMediaItem[]>
}

export function isThreadsUrl(rawUrl: string): boolean {
   try {
      const parsed = new URL(rawUrl.trim())
      return (
         (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
         /(?:^|\.)threads\.(?:net|com)$/i.test(parsed.hostname)
      )
   } catch {
      return false
   }
}

export function createThreadsPlugin(deps: Partial<ThreadsPluginDeps> = {}): PluginDefinition {
   const fetchMedia = deps.fetchMedia ?? ((url: string) => fetchSiputzxThreads(url))

   return {
      usage: ['threads'],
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
                     'https://www.threads.net/@httpnald_/post/CwWvCFvJr_N/?igshid=NTc4MTIwNjQ2YQ=='
                  ),
                  m
               )
            }
            if (!isThreadsUrl(url)) return client.reply(m.chat, global.status.invalid, m)

            await client.sendReact(m.chat, '🕒', m.key)
            const old = Date.now()

            const items = await fetchMedia(url)
            if (!items.length) {
               return client.reply(m.chat, global.status.fail, m)
            }

            for (const item of items) {
               const ext = item.type === 'video' ? 'mp4' : 'jpg'
               await client.sendFile(
                  m.chat,
                  item.url,
                  Utils.filename(ext),
                  `🍟 *Fetching* : ${Date.now() - old} ms`,
                  m
               )
               await Utils.delay(1500)
            }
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

export const run: PluginDefinition = createThreadsPlugin()
