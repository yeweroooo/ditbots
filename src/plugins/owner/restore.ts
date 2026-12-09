import fsPromise from 'node:fs/promises'
import { models } from '../../lib/models.js'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['restore'],
   category: 'owner',
   async: async (m, { client, Config, system, Utils }) => {
      let tempFilePath: string | null = null
      try {
         if (!m.quoted || !/document/.test(m.quoted.mtype)) {
            return m.reply(
               Utils.texted('bold', '❌ Reply to the backup file first then reply with this feature.')
            )
         }

         await client.sendReact(m.chat, '🕒', m.key)

         const mediaBuffer = await m.quoted.download()
         if (!mediaBuffer) {
            return m.reply(Utils.texted('bold', '❌ File cannot be downloaded.'))
         }

         const fn = await Utils.getFile(mediaBuffer)
         tempFilePath = fn.file || null

         if (!fn.status || !tempFilePath) {
            return m.reply(Utils.texted('bold', '❌ File cannot be downloaded.'))
         }

         const data = await fsPromise.readFile(tempFilePath, 'utf-8')
         let parsed: unknown
         try {
            parsed = JSON.parse(data)
         } catch {
            return m.reply(Utils.texted('bold', '❌ Invalid backup JSON file.'))
         }

         if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return m.reply(Utils.texted('bold', '❌ Invalid backup JSON structure.'))
         }

         await system.proxy.restore(models.structure, data, Config.database)
         await m.reply('✅ Database was successfully restored.')
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      } finally {
         if (tempFilePath) {
            await fsPromise.unlink(tempFilePath).catch(() => {})
         }
      }
   },
   owner: true
}
