import { fetchSiputzxIgStalk, type SiputzxIgProfile } from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface IgStalkPluginDeps {
   fetchProfile: (username: string) => Promise<SiputzxIgProfile | null>
}

export function cleanIgUsername(rawInput: string): string {
   return rawInput
      .replace(/[@]/g, '')
      .replace(/(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, '')
      .split('/')[0]
      .replace(/[^a-zA-Z0-9._]/g, '')
}

export function createIgStalkPlugin(deps: Partial<IgStalkPluginDeps> = {}): PluginDefinition {
   const fetchProfile = deps.fetchProfile ?? ((username: string) => fetchSiputzxIgStalk(username))

   return {
      usage: ['igstalk'],
      use: 'username',
      category: 'utilities',
      async: async (m, { client, args, isPrefix, command, Utils, limitter }) => {
         try {
            const [username] = args
            if (!username) return client.reply(m.chat, Utils.example(isPrefix, command, 'hosico_cat'), m)

            const cleanUser = cleanIgUsername(username)
            if (!cleanUser) return client.reply(m.chat, Utils.example(isPrefix, command, 'hosico_cat'), m)

            await client.sendReact(m.chat, '🕒', m.key)
            const data = await fetchProfile(cleanUser)
            if (!data) {
               return client.reply(m.chat, '❌ Account not found.', m)
            }

            let caption = '乂  *I G - S T A L K*\n\n'
            caption += `   ◦  *Full Name* : ${data.fullName}\n`
            caption += `   ◦  *Username* : ${data.username}\n`
            caption += `   ◦  *Posts* : ${Utils.formatter(String(data.posts))}\n`
            caption += `   ◦  *Followers* : ${Utils.formatter(String(data.followers))}\n`
            caption += `   ◦  *Followings* : ${Utils.formatter(String(data.following))}\n`
            caption += `   ◦  *Bio* : ${data.bio}\n`
            caption += `   ◦  *Private* : ${Utils.switcher(data.isPrivate, '√', '×')}\n\n`
            caption += global.footer

            if (data.photoUrl) {
               await client.sendFile(m.chat, data.photoUrl, 'image.png', caption, m)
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
}

export const run: PluginDefinition = createIgStalkPlugin()
