import { fetchSiputzxTiktok, type SiputzxTiktokMedia } from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface TiktokPluginDeps {
   fetchTiktok: (url: string) => Promise<SiputzxTiktokMedia | null>
}

export function isTikTokUrl(rawUrl: string): boolean {
   try {
      const parsed = new URL(rawUrl.trim())
      return (
         (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
         /(?:^|\.)(?:tiktok\.com|tt\.site)$/i.test(parsed.hostname)
      )
   } catch {
      return false
   }
}

export function createTiktokPlugin(deps: Partial<TiktokPluginDeps> = {}): PluginDefinition {
   const fetchTiktok = deps.fetchTiktok ?? ((url: string) => fetchSiputzxTiktok(url))

   return {
      usage: ['tiktok', 'tikmp3', 'tikwm'],
      hidden: ['tt'],
      use: 'link',
      category: 'downloader',
      async: async (m, { client, args, isPrefix, command, Utils, limitter }) => {
         try {
            const [url] = args
            if (!url) {
               return client.reply(m.chat, Utils.example(isPrefix, command, 'https://vm.tiktok.com/ZSR7c5G6y/'), m)
            }
            if (!isTikTokUrl(url)) return client.reply(m.chat, global.status.invalid, m)

            await client.sendReact(m.chat, '🕒', m.key)
            const old = Date.now()

            const data = await fetchTiktok(url)
            if (!data) {
               return client.reply(m.chat, global.status.fail, m)
            }

            if (command === 'tikmp3') {
               if (!data.audio) return client.reply(m.chat, global.status.fail, m)
               await client.sendFile(m.chat, data.audio, 'audio.mp3', '', m)
               limitter()
               return
            }

            if (command === 'tikwm') {
               if (!data.videoWM) return client.reply(m.chat, global.status.fail, m)
               await client.sendFile(m.chat, data.videoWM, 'video.mp4', `🍟 *Fetching* : ${Date.now() - old} ms`, m)
               limitter()
               return
            }

            let caption = '乂  *T I K T O K*\n\n'
            caption += `   ◦  *ID* : ${data.id}\n`
            caption += `   ◦  *Author* : ${data.authorName} (@${data.authorHandle})\n`
            caption += `   ◦  *Music* : ${data.musicTitle}\n\n`
            caption += '乂  *C A P T I O N*\n\n'
            caption += data.caption

            if (data.video) {
               await client.sendFile(m.chat, data.video, 'video.mp4', caption, m)
               limitter()
               return
            }

            if (data.photos.length) {
               const files = data.photos.map((photoUrl, i) => ({
                  url: photoUrl,
                  type: 'image',
                  caption: i === 0 ? caption : ''
               }))
               await client.sendAlbumMessage(m.chat, files, m)
               limitter()
               return
            }

            await client.reply(m.chat, global.status.fail, m)
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      error: false,
      limit: true
   }
}

export const run: PluginDefinition = createTiktokPlugin()
