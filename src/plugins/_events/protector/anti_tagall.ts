import type { PluginDefinition } from '../../../types/bot.js'

export const run: PluginDefinition = {
   async: async (m, { client, isAdmin, isOwner }) => {
      try {
         if (isOwner || isAdmin || m.fromMe) return

         const rawMessage = m.message?.[m.mtype || 'none']
         const messageObj =
            rawMessage && typeof rawMessage === 'object'
               ? (rawMessage as Record<string, unknown>)
               : null
         const contextInfo =
            messageObj?.contextInfo && typeof messageObj.contextInfo === 'object'
               ? (messageObj.contextInfo as Record<string, unknown>)
               : null

         const hasManyMentions = (m.mentionedJid?.length ?? 0) > 10
         const hasNonJidMentions = Boolean(
            contextInfo?.nonJidMentions ?? m.contextInfo?.nonJidMentions
         )

         if (!hasManyMentions && !hasNonJidMentions) return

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
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   group: true,
   botAdmin: true
}
