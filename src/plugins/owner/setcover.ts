import sharp from 'sharp'
import type { PluginDefinition } from '../../types/bot.js'

async function crop(
   inputBuffer: Buffer,
   aspectRatio = 16 / 9,
   quality = 50
): Promise<Buffer | undefined> {
   try {
      const meta = await sharp(inputBuffer).metadata()
      const isRotated = (meta.orientation ?? 0) >= 5
      const width = isRotated ? (meta.height ?? 0) : (meta.width ?? 0)
      const height = isRotated ? (meta.width ?? 0) : (meta.height ?? 0)
      if (!width || !height) return undefined

      const currentRatio = width / height
      const cropWidth = currentRatio > aspectRatio ? Math.round(height * aspectRatio) : width
      const cropHeight = currentRatio > aspectRatio ? height : Math.round(width / aspectRatio)

      return await sharp(inputBuffer)
         .rotate()
         .resize(cropWidth, cropHeight, { fit: 'cover', position: 'center' })
         .jpeg({ quality })
         .toBuffer()
   } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('Error cropping image:', message)
      return undefined
   }
}

export const run: PluginDefinition = {
   usage: ['setcover'],
   hidden: ['cover'],
   use: 'reply foto',
   category: 'owner',
   async: async (m, { client, setting, Utils }) => {
      try {
         const q = m.quoted ? m.quoted : m
         const mime = client.message.get(q)?.mimetype || ''

         if (!/image/.test(mime)) {
            return client.reply(m.chat, Utils.texted('bold', '❌ Image not found.'), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)
         const rawMedia = await q.download()
         if (!rawMedia) throw new Error(global.status.wrong)

         const buffer = await crop(rawMedia)
         if (!buffer) throw new Error(global.status.wrong)

         setting.cover = buffer.toString('base64')
         await client.reply(m.chat, Utils.texted('bold', '✅ Cover successfully set.'), m)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
