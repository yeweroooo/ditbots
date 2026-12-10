import { fetchMirrorOcr } from '../../lib/mirrors.js'
import { truncateOutput } from '../../lib/security.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface OcrPluginDeps {
   extractText: (buffer: Buffer, mime?: string) => Promise<string | null>
}

export function createOcrPlugin(deps: Partial<OcrPluginDeps> = {}): PluginDefinition {
   const extractText = deps.extractText ?? ((buffer: Buffer, mime?: string) => fetchMirrorOcr(buffer, { mime }))

   return {
      usage: ['ocr'],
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

            const text = await extractText(buffer, mime)
            if (text === null) return client.reply(m.chat, global.status.fail, m)

            await client.reply(m.chat, truncateOutput(text || '-'), m)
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

export const run: PluginDefinition = createOcrPlugin()
