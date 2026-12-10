import {
   deliverFacebookMedia,
   isFacebookUrl,
   replyFacebookError,
   type FacebookPluginDeps
} from '../../downloader/facebook.js'
import type { PluginDefinition } from '../../../types/bot.js'

const FB_REGEX = /(?:facebook\.com|fb\.watch|fb\.com)/i
const MAX_AUTODL_LINKS = 3

function extractFacebookLinks(rawLinks: readonly string[]): string[] {
   const seen = new Set<string>()
   const links: string[] = []

   for (const raw of rawLinks) {
      const trimmed = raw.trim()
      if (!isFacebookUrl(trimmed) || seen.has(trimmed)) continue
      seen.add(trimmed)
      links.push(trimmed)
      if (links.length >= MAX_AUTODL_LINKS) break
   }

   return links
}

export function createAutoDlFbPlugin(deps: Partial<FacebookPluginDeps> = {}): PluginDefinition {
   return {
      regex: FB_REGEX,
      async: async (m, { client, body, users, Config, Utils, limitter }) => {
         const extract = body ? Utils.generateLink(body) : null
         if (!extract) return

         const links = extractFacebookLinks(extract)
         if (!links.length) return

         let deliveredAny = false
         try {
            await client.sendReact(m.chat, '🕒', m.key)
            Utils.hitstat('fb', m.sender)

            for (const link of links) {
               if (await deliverFacebookMedia(link, m, { client, users, Config, Utils }, deps)) {
                  deliveredAny = true
               }
            }
         } catch (e) {
            await replyFacebookError(e, m, client)
         } finally {
            if (deliveredAny) limitter()
         }
      },
      limit: true,
      download: true
   }
}

export const run: PluginDefinition = createAutoDlFbPlugin()
