import type { PluginDefinition } from '../../../types/bot.js'

export const run: PluginDefinition = {
   async: async (m, { client, groupSet, isAdmin }) => {
      try {
         if (!groupSet?.antitagsw || isAdmin || m.fromMe) return
         if (!/groupStatus/.test(m.mtype || '')) return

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
