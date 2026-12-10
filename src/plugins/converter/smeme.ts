import { uploadTempImage } from '../../lib/mirrors.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface SmemePluginDeps {
   uploadImage: (buffer: Buffer, mime?: string) => Promise<string | null>
}

export function createSmemePlugin(deps: Partial<SmemePluginDeps> = {}): PluginDefinition {
   const uploadImage = deps.uploadImage ?? ((buffer: Buffer, mime?: string) => uploadTempImage(buffer, { mime }))

   return {
      usage: ['smeme'],
      use: 'text | text',
      category: 'converter',
      async: async (m, { client, text, isPrefix, command, Utils, limitter, setting }) => {
         try {
            if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'Hi | Dude'), m)

            const q = m.quoted ?? m
            const mime = client.message.get(q)?.mimetype ?? ''
            if (!mime) return client.reply(m.chat, Utils.texted('bold', '❌ Reply photo.'), m)
            if (!/image\/(jpe?g|png)/i.test(mime)) {
               return client.reply(m.chat, Utils.texted('bold', '❌ Only for photo.'), m)
            }

            await client.sendReact(m.chat, '🕒', m.key)
            const img = await q.download()
            if (!img) return client.reply(m.chat, global.status.wrong, m)

            const uploadedUrl = await uploadImage(img, mime)
            if (!uploadedUrl) return client.reply(m.chat, global.status.fail, m)

            const [topRaw, bottomRaw] = text.split('|')
            const top = topRaw ? topRaw : ' '
            const bottom = bottomRaw ?? ''
            const memeUrl = new URL(
               `https://api.memegen.link/images/custom/${encodeURIComponent(top)}/${encodeURIComponent(bottom)}.png`
            )
            memeUrl.searchParams.set('background', uploadedUrl)

            await client.sendSticker(m.chat, memeUrl.toString(), m, {
               packname: setting.sk_pack,
               author: setting.sk_author
            })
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

export const run: PluginDefinition = createSmemePlugin()
