import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['me'],
   category: 'user info',
   async: async (m, { client, blockList, Config, users, setting, Utils }) => {
      try {
         if (!users) {
            return await client.reply(m.chat, global.status.fail, m)
         }

         const avatar = (await client.profilePicture?.(m.sender).catch(() => null)) ?? null
         const senderJid = m.rawNode?.attrs?.participant ?? m.rawNode?.attrs?.from
         const safeBlockList = blockList ?? []
         const blocked = Boolean(
            (senderJid && safeBlockList.includes(senderJid)) ||
               (users.lid && safeBlockList.includes(users.lid)) ||
               safeBlockList.includes(m.sender)
         )
         const groupData = m.isGroup ? global.db.groups.get(m.chat) : null
         const memberData = groupData?.member
            ? (groupData.member[m.sender] ?? Utils.getMemberBySender(groupData.member, m.sender))
            : null
         const warningCount = m.isGroup ? (memberData?.warning ?? 0) : (users.warning ?? 0)
         const bannedStatus =
            users.ban_temporary > 0 && Date.now() - users.ban_temporary < Config.timeout
               ? `${Utils.toTime(users.ban_temporary + Config.timeout - Date.now())} (${Config.timeout / 60000} min)`
               : users.banned
                  ? '√'
                  : '×'

         let caption = `乂  *U S E R - P R O F I L E*\n\n`
         caption += `   ◦  *Name* : ${m.pushName || '-'}\n`
         caption += `   ◦  *Limit* : ${Utils.formatNumber(users.limit)}\n`
         caption += `   ◦  *Hitstat* : ${Utils.formatNumber(users.hit)}\n`
         caption += `   ◦  *Warning* : ${warningCount} / 5\n\n`
         caption += `乂  *U S E R - S T A T U S*\n\n`
         caption += `   ◦  *Blocked* : ${blocked ? '√' : '×'}\n`
         caption += `   ◦  *Banned* : ${bannedStatus}\n`
         caption += `   ◦  *Use In Private* : ${global.db.chats.get(m.sender) ? '√' : '×'}\n`
         caption += `   ◦  *Premium* : ${users.premium ? '√' : '×'}\n`
         caption += `   ◦  *Expired* : ${users.expired === 0 ? '-' : Utils.timeReverse(Math.max(0, users.expired - Date.now()))}\n\n`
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
