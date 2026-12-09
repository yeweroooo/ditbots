import { format } from 'date-fns'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['couple'],
   category: 'group',
   async: async (m, { client, participants }) => {
      try {
         const members = (participants ?? []).map((u) => u.id).filter(Boolean)
         if (members.length < 2) {
            return await client.reply(m.chat, '❌ Need at least 2 members in this group.', m)
         }

         const idx1 = Math.floor(Math.random() * members.length)
         let idx2 = Math.floor(Math.random() * (members.length - 1))
         if (idx2 >= idx1) idx2 += 1

         const tag1 = members[idx1]
         const tag2 = members[idx2]
         const now = Date.now()

         return await client.reply(
            m.chat,
            `Random Best Couple : @${tag1.replace(/@.+/, '')} 💞 @${tag2.replace(/@.+/, '')}, New couple of the day may be chosen at _${format(now, 'dd/MM/yy HH:mm')}._`,
            m
         )
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   group: true
}
