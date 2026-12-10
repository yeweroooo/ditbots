import type { PluginDefinition } from '../../types/bot.js'

export type StickerRotation = 'flip' | 'flop'

export interface RotateStickerPluginDeps {
   rotateBuffer: (buffer: Buffer, direction: StickerRotation) => Promise<Buffer>
}

export async function rotateStickerBuffer(
   buffer: Buffer,
   direction: StickerRotation
): Promise<Buffer> {
   const { default: sharp } = await import('sharp')
   const pipeline = sharp(buffer, { animated: true })
   return (direction === 'flip' ? pipeline.flip() : pipeline.flop())
      .webp({ lossless: true })
      .toBuffer()
}

export function createRotateStickerPlugin(
   deps: Partial<RotateStickerPluginDeps> = {}
): PluginDefinition {
   const rotateBuffer = deps.rotateBuffer ?? rotateStickerBuffer

   return {
      usage: ['flip', 'flop'],
      use: 'reply sticker',
      category: 'utilities',
      async: async (m, { client, command, setting, Utils, limitter }) => {
         try {
            const q = m.quoted ?? m
            const mime = client.message.get(q)?.mimetype ?? ''
            const direction: StickerRotation = command.toLowerCase() === 'flip' ? 'flip' : 'flop'

            if (!/webp/i.test(mime)) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', `❌ Reply to the sticker you want to ${direction}.`),
                  m
               )
            }

            await client.sendReact(m.chat, '🕒', m.key)

            const buffer = await q.download()
            if (!buffer) return client.reply(m.chat, Utils.texted('bold', '❌ Failed to download sticker.'), m)

            const result = await rotateBuffer(buffer, direction)
            await client.sendSticker(m.chat, result, m, {
               packname: setting.sk_pack,
               author: setting.sk_author,
               meta: true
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

export const run: PluginDefinition = createRotateStickerPlugin()
