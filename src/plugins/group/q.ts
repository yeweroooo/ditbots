import type { PluginDefinition } from '../../types/bot.js'

type StoredMessageMap = Record<
   string,
   { contextInfo?: { quotedMessage?: unknown } } | undefined
>

export const run: PluginDefinition = {
   usage: ['q'],
   use: 'reply chat',
   category: 'group',
   async: async (m, { client, store, Utils }) => {
      try {
         if (!m.quoted?.id) {
            return await client.reply(
               m.chat,
               Utils.texted('bold', '❌ Reply to message that contain quoted.'),
               m
            )
         }

         const result = await store?.loadMessage?.(m.chat, m.quoted.id)
         const msgMap = result?.message as StoredMessageMap | undefined
         const inner = result?.mtype ? msgMap?.[result.mtype] : undefined
         const quoted = inner?.contextInfo?.quotedMessage

         if (!quoted) {
            return await client.reply(
               m.chat,
               Utils.texted('bold', '❌ Message does not contain quoted.'),
               m
            )
         }

         return await client.message.send(m.chat, quoted, { forward: { score: 4 } })
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
