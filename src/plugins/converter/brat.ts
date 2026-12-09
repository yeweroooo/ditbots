import { createBratSvg } from '@ghuts/brat'
import type { PluginDefinition } from '../../types/bot.js'

const MAX_BRAT_CHARS = 120
const BRAT_STICKER_SIZE = 512

export async function renderBratPngBuffer(text: string): Promise<Buffer> {
   // Generate SVG before importing sharp so @ghuts/brat configures FONTCONFIG_FILE first.
   const svg = await createBratSvg({
      text,
      size: BRAT_STICKER_SIZE,
      layout: 'full'
   })
   const { default: sharp } = await import('sharp')
   return sharp(Buffer.from(svg)).png().toBuffer()
}

export const run: PluginDefinition = {
   usage: ['brat'],
   use: 'text',
   category: 'converter',
   async: async (m, { client, text, isPrefix, command, Utils, limitter, setting }) => {
      try {
         const input = (text ?? '').trim()
         if (!input) {
            return client.reply(m.chat, Utils.example(isPrefix, command, 'ditbots'), m)
         }

         if (input.length > MAX_BRAT_CHARS) {
            return client.reply(
               m.chat,
               Utils.texted('bold', `❌ Max ${MAX_BRAT_CHARS} characters.`),
               m
            )
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const buffer = await renderBratPngBuffer(input)

         await client.sendSticker(m.chat, buffer, m, {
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
