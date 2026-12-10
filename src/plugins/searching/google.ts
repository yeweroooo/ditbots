import fs from 'node:fs/promises'
import { assertSafePublicUrl, truncateOutput } from '../../lib/security.js'
import {
   searchSiputzxImages,
   searchSiputzxWeb,
   type SiputzxWebResult
} from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface GoogleSearchPluginDeps {
   searchWeb: (query: string) => Promise<SiputzxWebResult[]>
   searchImages: (query: string) => Promise<string[]>
   assertSafeUrl: (rawUrl: string) => Promise<URL>
}

export function createGoogleSearchPlugin(
   deps: Partial<GoogleSearchPluginDeps> = {}
): PluginDefinition {
   const searchWeb = deps.searchWeb ?? ((query: string) => searchSiputzxWeb(query))
   const searchImages = deps.searchImages ?? ((query: string) => searchSiputzxImages(query))
   const assertSafeUrl = deps.assertSafeUrl ?? assertSafePublicUrl

   return {
      usage: ['google', 'goimg'],
      use: 'query',
      category: 'searching',
      async: async (m, { client, text, isPrefix, command, Utils, limitter }) => {
         try {
            if (!text) return client.reply(m.chat, Utils.example(isPrefix, command, 'cat'), m)
            if (Utils.isUrl(text.trim())) {
               return client.reply(m.chat, '❌ This command only accepts query keywords, not a URL.', m)
            }

            await client.sendReact(m.chat, '🕒', m.key)
            const query = text.trim()

            if (command === 'google') {
               const results = await searchWeb(query)
               if (!results.length) {
                  return client.reply(m.chat, global.status.fail, m)
               }

               let caption = '乂  *W E B - S E A R C H*\n\n'
               results.slice(0, 10).forEach((v, i) => {
                  caption += `*${i + 1}. ${v.title}*\n`
                  caption += `   ◦  *Snippet* : ${v.description}\n`
                  caption += `   ◦  *Link* : ${v.url}\n\n`
               })
               caption += global.footer

               await client.reply(m.chat, truncateOutput(caption), m)
               limitter()
               return
            }

            if (command === 'goimg') {
               const images = await searchImages(query)
               if (!images.length) {
                  return client.reply(m.chat, global.status.fail, m)
               }

               const randomItems = [...images].sort(() => 0.5 - Math.random()).slice(0, 5)
               let sentCount = 0

               for (const imageUrl of randomItems) {
                  try {
                     await assertSafeUrl(imageUrl)
                  } catch {
                     continue
                  }

                  const file = await Utils.getFile(imageUrl)
                  try {
                     if (!file?.status || !/image\/(png|jpe?g|webp)/i.test(file.mime)) continue

                     const imageBuffer = await fs.readFile(file.file)
                     let caption = '乂  *I M A G E - S E A R C H*\n\n'
                     caption += `   ◦  *Query* : ${query}\n`
                     caption += `   ◦  *Source* : ${imageUrl}\n\n`
                     caption += global.footer

                     await client.sendFile(m.chat, imageBuffer, '', caption, m)
                     sentCount += 1
                     await Utils.delay(2500)
                  } finally {
                     if (file?.file) {
                        await fs.unlink(file.file).catch(() => {})
                     }
                  }
               }

               if (!sentCount) {
                  return client.reply(m.chat, global.status.fail, m)
               }

               limitter()
            }
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      error: false,
      restrict: true,
      limit: true
   }
}

export const run: PluginDefinition = createGoogleSearchPlugin()
