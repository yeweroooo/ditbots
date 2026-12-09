import { Converter } from '@neoxr/zapo'
import type { PluginDefinition, ZapoSocket } from '../../types/bot.js'

type GroupStatusSocket = ZapoSocket & {
   groupStatus?: (
      jid: string,
      content: unknown,
      options?: Record<string, unknown>
   ) => Promise<unknown>
}

export const run: PluginDefinition = {
   usage: ['swgc'],
   use: 'text or reply media',
   category: 'group',
   async: async (m, { client, text, command, Config, Utils }) => {
      try {
         const sock = client as GroupStatusSocket
         if (!sock.groupStatus) {
            return await client.reply(m.chat, global.status.fail, m)
         }

         const statusOpts = {
            private: {
               name: Config.owner_name || 'ditbots',
               emoji: '😈'
            }
         }

         const q = m.quoted ?? m
         const type = q.mtype

         if (/audio/.test(type)) {
            const origin = client.message.get(q)
            if (!origin) {
               return await client.reply(m.chat, global.status.fail, m)
            }

            await client.sendReact(m.chat, '🕒', m.key)

            let message: Record<string, unknown> = {
               [type]: origin
            }

            if (!origin.ptt) {
               const buffer = await q.download()
               if (!buffer) {
                  return await client.reply(m.chat, global.status.fail, m)
               }

               const convert = await Converter.toPTT(buffer)
               const result = await client.waUpload(convert, { type: 'audio' })

               message = {
                  audioMessage: {
                     ...result,
                     mimetype: 'audio/ogg; codecs=opus',
                     ptt: true
                  }
               }
            }

            await sock.groupStatus(m.chat, { message }, statusOpts)
            return await client.sendReact(m.chat, '✅', m.key)
         }

         if (/image|video/.test(type)) {
            const origin = client.message.get(q)
            if (!origin) {
               return await client.reply(m.chat, global.status.fail, m)
            }

            await client.sendReact(m.chat, '🕒', m.key)

            const message = {
               [type]: {
                  ...origin,
                  ...(text ? { caption: text } : {})
               }
            }

            await sock.groupStatus(m.chat, { message }, statusOpts)
            return await client.sendReact(m.chat, '✅', m.key)
         }

         if (text || q.text) {
            if (!text && q.text?.includes(command)) {
               return await client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ Enter text or reply media.'),
                  m
               )
            }

            await client.sendReact(m.chat, '🕒', m.key)
            await sock.groupStatus(m.chat, { text: text || q.text }, statusOpts)
            return await client.sendReact(m.chat, '✅', m.key)
         }

         return await client.reply(
            m.chat,
            Utils.texted('bold', '❌ Enter text or reply media.'),
            m
         )
      } catch (e) {
         console.error(e)
         return await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   admin: true,
   group: true
}
