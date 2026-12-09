import type { PluginDefinition, ZapoMessage } from '../../types/bot.js'

type PollResultFn = (
   jid: string,
   poll: unknown,
   quoted?: ZapoMessage | null,
   options?: Record<string, unknown>
) => Promise<unknown>

export const run: PluginDefinition = {
   usage: ['pollresult'],
   category: 'example',
   async: async (m, { client }) => {
      try {
         const pollResult = (client as { pollResult?: PollResultFn }).pollResult
         if (!pollResult) return client.reply(m.chat, global.status.fail, m)

         const votes = [...global.db.users]
            .filter((v) => Boolean(v.name))
            .sort((a, b) => b.hit - a.hit)
            .map((v) => ({
               name: client.getName?.(v.jid) || v.name || '-',
               count: v.hit
            }))

         await pollResult.call(
            client,
            m.chat,
            {
               name: 'Top Users',
               votes
            },
            m,
            { exclusive: true }
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
