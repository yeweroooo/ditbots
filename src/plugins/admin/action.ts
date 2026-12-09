import type { PluginDefinition } from '../../types/bot.js'

interface ParticipantUpdateResult {
   code?: number
   jid?: string
}

export const run: PluginDefinition = {
   usage: ['add', 'promote', 'demote', 'kick'],
   use: 'mention or reply',
   category: 'admin tools',
   async: async (m, { client, text, command, participants, Utils }) => {
      try {
         let user = m.mentionedJid?.[0] || m.quoted?.sender

         const trimmed = text?.trim() ?? ''
         if (trimmed) {
            const validate = Utils.validatePhone(trimmed)
            if (validate.valid && typeof validate.jid_format === 'string') {
               user = validate.jid_format
            }
         }

         if (!user) {
            return await client.reply(
               m.chat,
               Utils.texted('bold', '❌ Mention, reply, or enter a valid number target.'),
               m
            )
         }

         const inGroup = (participants ?? []).some(
            (v) => v.id === user || v.lid === user || v.jid === user
         )
         if (command === 'kick' && !inGroup) {
            return await client.reply(
               m.chat,
               Utils.texted('bold', '❌ Target already left or does not exist in this group.'),
               m
            )
         }

         const action = command === 'kick' ? 'remove' : command
         const res = await client.groupParticipantsUpdate(m.chat, [user], action)
         const json = Array.isArray(res) ? (res[0] as ParticipantUpdateResult | undefined) : undefined

         if (json?.code !== 200) {
            throw new Error('❌ Action failed')
         }

         if (command === 'add') {
            const targetJid = json.jid ?? user
            return await m.reply(
               Utils.texted('bold', `✅ Successfully added @${targetJid.replace(/@.+/, '')} to the group.`)
            )
         }

         return await m.reply(
            Utils.texted(
               'bold',
               `✅ @${user.replace(/@.+/, '')} was ${command === 'kick' ? 'removed' : `${command}d`}`
            )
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
