import type { PluginDefinition } from '../../../types/bot.js'

const WHATSAPP_LINK_REGEX =
   /\bhttps?:\/\/(?:chat\.whatsapp\.com\/[a-zA-Z0-9]+|wa\.me\/[0-9]+|whatsapp\.com\/channel\/[a-zA-Z0-9]+)/gi
const GROUP_ID_REGEX = /chat\.whatsapp\.com\/([a-zA-Z0-9]+)/

function cleanUrl(rawUrl: string): string | null {
   try {
      const urlObj = new URL(rawUrl)
      urlObj.search = ''
      return urlObj.toString()
   } catch {
      return null
   }
}

function getGroupId(url: string): string | null {
   const match = url.match(GROUP_ID_REGEX)
   return match ? match[1] : null
}

export const run: PluginDefinition = {
   async: async (m, { client, body, groupSet, isAdmin }) => {
      try {
         if (!groupSet?.antilink || isAdmin || m.fromMe) return

         const mediaName = client.message.get(m)?.name
         const matches = body?.match(WHATSAPP_LINK_REGEX) || mediaName?.match(WHATSAPP_LINK_REGEX)
         if (!matches?.length) return

         let ownInviteCode: string | null = null

         for (const rawUrl of matches) {
            const link = cleanUrl(rawUrl)
            if (!link) continue

            if (/chat\.whatsapp\.com/i.test(link)) {
               ownInviteCode ??= await client.groupInviteCode(m.chat)
               if (getGroupId(link) === ownInviteCode) continue
            }

            await client.message.send(m.chat, {
               type: 'revoke',
               target: {
                  remoteJid: m.chat,
                  id: m.key?.id || m.id,
                  fromMe: false,
                  participant: m.sender
               }
            })
            await client.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
            return
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   group: true,
   botAdmin: true
}
