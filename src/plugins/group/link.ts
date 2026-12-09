import type { PluginDefinition, ZapoSocket } from '../../types/bot.js'

type GroupInviteSocket = ZapoSocket & {
   groupInviteCode: (jid: string, mode?: string) => Promise<string>
}

export const run: PluginDefinition = {
   usage: ['link'],
   hidden: ['getlink'],
   category: 'group',
   async: async (m, { client }) => {
      try {
         const link = await (client as GroupInviteSocket).groupInviteCode(m.chat, 'link')
         return await client.reply(m.chat, link, m)
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   group: true,
   botAdmin: true
}
