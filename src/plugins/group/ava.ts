import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['ava'],
   use: 'mention or reply',
   category: 'group',
   async: async (m, { client, text, Utils }) => {
      try {
         let user = m.mentionedJid?.[0] || m.quoted?.sender
         const trimmed = text?.trim() ?? ''

         if (trimmed) {
            const validate = Utils.validatePhone(trimmed)
            if (validate.valid && typeof validate.jid_format === 'string') {
               user = validate.jid_format
            } else if (!user) {
               const cleanNum = trimmed.replace(/[^0-9]/g, '')
               if (cleanNum.length > 0 && cleanNum.length <= 16) {
                  user = `${cleanNum}@s.whatsapp.net`
               }
            }
         }

         if (!user) {
            return await client.reply(
               m.chat,
               Utils.texted('bold', '❌ Mention, reply, or enter a valid number target.'),
               m
            )
         }

         const avatar = (await client.profilePicture?.(user).catch(() => null)) ?? null
         if (!avatar) {
            return await client.reply(
               m.chat,
               Utils.texted('bold', "❌ Target didn't put a profile picture."),
               m
            )
         }

         return await client.sendFile(m.chat, avatar, '', '', m)
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
