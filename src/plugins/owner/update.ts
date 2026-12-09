import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { truncateOutput } from '../../lib/security.js'
import type { PluginDefinition } from '../../types/bot.js'

const execFileAsync = promisify(execFile)
const GIT_TIMEOUT_MS = 60_000

export const run: PluginDefinition = {
   usage: ['update'],
   hidden: ['up'],
   category: 'owner',
   async: async (m, { client, Utils }) => {
      try {
         await client.sendReact(m.chat, '🕒', m.key)

         const { stdout } = await execFileAsync('git', ['pull'], { timeout: GIT_TIMEOUT_MS })
         const output = truncateOutput(stdout.trim())

         if (stdout.includes('Already up to date')) {
            return client.reply(m.chat, Utils.texted('bold', `✅ ${output}`), m)
         }

         await client.reply(m.chat, `✅ Update successful:\n\n${output}`, m)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
