import fsPromise from 'node:fs/promises'
import path from 'node:path'
import { models } from '../../lib/models.js'
import { sanitizeFilename } from '../../lib/security.js'
import type { PluginDefinition } from '../../types/bot.js'

export const run: PluginDefinition = {
   usage: ['backup'],
   category: 'owner',
   async: async (m, { client, Config, system }) => {
      let filePath: string | null = null
      try {
         await client.sendReact(m.chat, '🕒', m.key)
         const data = await system.proxy.backup(models.structure, Config.database)
         const now = new Intl.DateTimeFormat('en-CA', {
            timeZone: process.env.TZ || 'Asia/Jakarta',
            hour12: false,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
         })
            .format(new Date())
            .replace(', ', '_')
            .replace(/:/g, '-')

         const filename = sanitizeFilename(`${Config.database}-${now}.json`, 'backup.json')
         const tempDir = path.resolve('./temp')
         await fsPromise.mkdir(tempDir, { recursive: true })
         filePath = path.join(tempDir, filename)

         await fsPromise.writeFile(filePath, data, 'utf-8')
         const buffer = await fsPromise.readFile(filePath)
         await client.sendFile(m.chat, buffer, filename, '', m)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      } finally {
         if (filePath) {
            await fsPromise.unlink(filePath).catch(() => {})
         }
      }
   },
   owner: true
}
