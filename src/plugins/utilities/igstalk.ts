import type { PluginDefinition } from '../../types/bot.js'

interface IgStalkData {
   username?: string
   post?: string | number
   follower?: string | number
   following?: string | number
   about?: string
   private?: boolean
   photo?: string
}

export const run: PluginDefinition = {
   usage: ['igstalk'],
   use: 'username',
   category: 'utilities',
   async: async (m, { client, args, isPrefix, command, Utils, limitter }) => {
      try {
         const [username] = args
         if (!username) return client.reply(m.chat, Utils.example(isPrefix, command, 'hosico_cat'), m)

         const cleanUser = username
            .replace(/[@]/g, '')
            .replace(/(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, '')
            .replace(/[^a-zA-Z0-9._]/g, '')

         if (!cleanUser) return client.reply(m.chat, Utils.example(isPrefix, command, 'hosico_cat'), m)

         await client.sendReact(m.chat, '🕒', m.key)
         const json = await Api.neoxr<IgStalkData>('/igstalk', { username: cleanUser })
         if (!json.status || !json.data) {
            return client.reply(m.chat, `❌ ${json.msg || 'Account not found.'}`, m)
         }

         const data = json.data
         let caption = '乂  *I G - S T A L K*\n\n'
         caption += `   ◦  *Username* : ${data.username || '-'}\n`
         caption += `   ◦  *Posts* : ${data.post ?? 0}\n`
         caption += `   ◦  *Followers* : ${data.follower ?? 0}\n`
         caption += `   ◦  *Followings* : ${data.following ?? 0}\n`
         caption += `   ◦  *Bio* : ${data.about || '-'}\n`
         caption += `   ◦  *Private* : ${Utils.switcher(Boolean(data.private), '√', '×')}\n\n`
         caption += global.footer

         if (data.photo) {
            await client.sendFile(m.chat, data.photo, 'image.png', caption, m)
         } else {
            await client.reply(m.chat, caption, m)
         }
         limitter()
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
