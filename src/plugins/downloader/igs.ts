import type { PluginDefinition } from '../../types/bot.js'

interface IgMediaItem {
   url: string
   type?: string
}

function isInstagramStoryUrl(rawUrl: string): boolean {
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

export const run: PluginDefinition = {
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

         const json = await Api.neoxr<IgMediaItem[]>('/ig', { url })
         if (!json.status || !Array.isArray(json.data) || !json.data.length) {
            return client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
         }

         const files = json.data.map((v) => ({
            url: v.url,
            type: v.type === 'mp4' ? 'video' : 'image'
         }))

         if (files.length === 1) {
            await client.sendFile(
               m.chat,
               files[0].url,
               Utils.filename(files[0].type === 'video' ? 'mp4' : 'jpg'),
               `🍟 *Fetching* : ${Date.now() - old} ms`,
               m
            )
            limitter()
            return
         }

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
