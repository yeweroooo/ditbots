import type { PluginDefinition } from '../../types/bot.js'

interface PinMediaItem {
   url: string
}

function isPinterestUrl(rawUrl: string): boolean {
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

export const run: PluginDefinition = {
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

         const json = await Api.neoxr<PinMediaItem[]>('/pin', { url })
         if (!json.status) {
            return client.reply(m.chat, `❌ ${json.msg || 'An error occurred while processing the data.'}`, m)
         }
         if (!Array.isArray(json.data) || !json.data.length) {
            return client.reply(m.chat, '❌ No media found.', m)
         }

         if (json.data.length === 1) {
            await client.sendFile(m.chat, json.data[0].url, '', `🍟 *Fetching* : ${Date.now() - old} ms`, m)
            limitter()
            return
         }

         const files = json.data.map((v, i) => ({
            url: v.url,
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
