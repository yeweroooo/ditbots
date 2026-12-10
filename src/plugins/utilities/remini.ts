import { fetchMirrorUpscale, uploadTempImage } from '../../lib/mirrors.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface ReminiPluginDeps {
   uploadImage: (buffer: Buffer, mime?: string) => Promise<string | null>
   upscaleImage: (imageUrl: string) => Promise<string | null>
}

export function createReminiPlugin(deps: Partial<ReminiPluginDeps> = {}): PluginDefinition {
   const uploadImage = deps.uploadImage ?? ((buffer: Buffer, mime?: string) => uploadTempImage(buffer, { mime }))
   const upscaleImage = deps.upscaleImage ?? ((imageUrl: string) => fetchMirrorUpscale(imageUrl))

   return {
      usage: ['remini'],
      use: 'reply photo',
      category: 'utilities',
      async: async (m, { client, Utils, limitter }) => {
         try {
            const q = m.quoted ?? m
            const mime = client.message.get(q)?.mimetype ?? ''

            if (!/image\/(jpe?g|png)/i.test(mime)) {
               return client.reply(m.chat, Utils.texted('bold', '❌ Reply to or send a photo.'), m)
            }

            await client.sendReact(m.chat, '🕒', m.key)

            const buffer = await q.download()
            if (!buffer) return client.reply(m.chat, Utils.texted('bold', '❌ Failed to download image.'), m)

            const imageUrl = await uploadImage(buffer, mime)
            if (!imageUrl) return client.reply(m.chat, global.status.fail, m)

            const enhancedUrl = await upscaleImage(imageUrl)
            if (!enhancedUrl) return client.reply(m.chat, global.status.fail, m)

            await client.sendFile(m.chat, enhancedUrl, 'image.jpg', '', m)
            limitter()
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      error: false,
      limit: true,
      premium: true
   }
}

export const run: PluginDefinition = createReminiPlugin()
