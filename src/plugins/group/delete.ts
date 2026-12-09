import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['delete'],
   hidden: ['del'],
   use: 'reply chat',
   category: 'group',
   async: async (m, { client, isAdmin, isBotAdmin, isOwner }) => {
      try {
         if (!m.quoted?.id) return

         const botJid = client.decodeJid(client.getCredentials()?.meJid)
         const isBotMessage = Boolean(m.quoted.fromMe || (botJid && m.quoted.sender === botJid))

         // Prevent non-admins from abusing bot admin privileges to revoke others' messages.
         if (!isBotMessage) {
            if (!isAdmin && !isOwner) {
               return await client.reply(m.chat, global.status.admin, m)
            }
            if (!isBotAdmin) {
               return await client.reply(m.chat, global.status.botAdmin, m)
            }
         }

         return await client.message.send(m.chat, {
            type: 'revoke',
            target: {
               remoteJid: m.chat,
               id: m.quoted.id,
               fromMe: isBotMessage,
               participant: m.quoted.sender
            }
         })
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   group: true
}
