import type { PluginDefinition, ZapoGroupMetadata, ZapoSocket } from '../../types/bot.js'

type GroupSetSocket = ZapoSocket & {
   groupMetadata?: (jid: string, useCache?: boolean) => Promise<ZapoGroupMetadata>
   group: ZapoSocket['group'] & {
      setDescription: (jid: string, desc: string, prevDescId?: string) => Promise<unknown>
   }
}

export const run: PluginDefinition = {
   usage: ['setdesc', 'setname'],
   use: 'text',
   category: 'admin tools',
   async: async (m, { client, text, isPrefix, command, groupMetadata, Utils }) => {
      try {
         const value = m.quoted?.text || text

         if (command === 'setname') {
            if (!value?.trim()) {
               return await client.reply(m.chat, Utils.example(isPrefix, command, 'CHATBOT'), m)
            }
            if (value.length > 25) {
               return await client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ Text is too long, maximum 25 characters.'),
                  m
               )
            }

            await client.group.setSubject(m.chat, value)
            return await client.reply(
               m.chat,
               Utils.texted('bold', '✅ Group name has been successfully updated.'),
               m
            )
         }

         if (!value?.trim()) {
            return await client.reply(
               m.chat,
               Utils.example(isPrefix, command, "Follow the rules if you don't want to be kicked."),
               m
            )
         }

         const sock = client as GroupSetSocket
         const meta = (await sock.groupMetadata?.(m.chat, false).catch(() => null)) ?? groupMetadata
         const prevDescId = typeof meta?.descId === 'string' ? meta.descId : undefined

         await sock.group.setDescription(m.chat, value, prevDescId)
         return await client.reply(
            m.chat,
            Utils.texted('bold', '✅ Group description has been successfully updated.'),
            m
         )
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   group: true,
   admin: true,
   botAdmin: true
}
