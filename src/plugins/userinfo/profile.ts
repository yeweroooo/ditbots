import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['profile'],
   use: 'mention or reply',
   category: 'user info',
   async: async (m, { client, text, blockList, setting, Config, Utils }) => {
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

         const target = global.db.users.get(user)
         if (!target) {
            return await client.reply(m.chat, Utils.texted('bold', "❌ Can't find user data."), m)
         }

         const avatar = (await client.profilePicture?.(user).catch(() => null)) ?? null
         const safeBlockList = blockList ?? []
         const blocked = Boolean(
            (target.lid && safeBlockList.includes(target.lid)) || safeBlockList.includes(user)
         )
         const groupData = m.isGroup ? global.db.groups.get(m.chat) : null
         const memberData = groupData?.member
            ? (groupData.member[user] ?? Utils.getMemberBySender(groupData.member, user))
            : null
         const warningCount = m.isGroup ? (memberData?.warning ?? 0) : (target.warning ?? 0)
         const bannedStatus =
            target.ban_temporary > 0 && Date.now() - target.ban_temporary < Config.timeout
               ? `${Utils.toTime(target.ban_temporary + Config.timeout - Date.now())} (${Config.timeout / 60000} min)`
               : target.banned
                  ? '√'
                  : '×'

         let caption = `乂  *U S E R - P R O F I L E*\n\n`
         caption += `   ◦  *Name* : ${target.name || '-'}\n`
         caption += `   ◦  *Limit* : ${Utils.formatNumber(target.limit)}\n`
         caption += `   ◦  *Hitstat* : ${Utils.formatNumber(target.hit)}\n`
         caption += `   ◦  *Warning* : ${warningCount} / 5\n\n`
         caption += `乂  *U S E R - S T A T U S*\n\n`
         caption += `   ◦  *Blocked* : ${blocked ? '√' : '×'}\n`
         caption += `   ◦  *Banned* : ${bannedStatus}\n`
         caption += `   ◦  *Use In Private* : ${global.db.chats.get(user) ? '√' : '×'}\n`
         caption += `   ◦  *Premium* : ${target.premium ? '√' : '×'}\n`
         caption += `   ◦  *Expired* : ${target.expired === 0 ? '-' : Utils.timeReverse(Math.max(0, target.expired - Date.now()))}\n\n`
         caption += global.footer

         const icon = setting.icon
            ? Utils.isUrl(setting.icon)
               ? setting.icon
               : Buffer.from(setting.icon, 'base64')
            : null

         return await client.sendMessageModify(m.chat, caption, m, {
            largeThumb: true,
            type: 'preview-link',
            ratio: 'square',
            thumbnail: avatar,
            icon
         })
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
