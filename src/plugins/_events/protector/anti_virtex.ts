import type { PluginDefinition } from '../../../types/bot.js'

const VIRTEX_PATTERN = /(?:৭৭৭৭৭৭৭৭|๒๒๒๒๒๒๒๒|๑๑๑๑๑๑๑๑|ดุท้่เึางืผิดุท้่เึางื)/i
const MAX_MESSAGE_LENGTH = 10_000

export const run: PluginDefinition = {
   async: async (m, { client, body, groupSet }) => {
      try {
         if (m.fromMe || !groupSet?.antivirtex || !body) return
         if (body.length <= MAX_MESSAGE_LENGTH && !VIRTEX_PATTERN.test(body)) return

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
