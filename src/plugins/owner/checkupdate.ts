import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { truncateOutput } from '../../lib/security.js'
import type { PluginDefinition } from '../../types/bot.js'

const execFileAsync = promisify(execFile)
const GIT_TIMEOUT_MS = 60_000

function censorTextEmail(text: string): string {
   return text.replace(
      /\b([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,})\b/g,
      (_match: string, local: string, domain: string): string => {
         const cLocal =
            local.length <= 2 ? `${local[0]}***` : `${local.slice(0, 2)}***${local.slice(-1)}`
         const dIndex = domain.indexOf('.')
         const dName = domain.slice(0, dIndex)
         const dExt = domain.slice(dIndex)
         const cDomain =
            dName.length <= 2 ? `${dName[0]}***` : `${dName.slice(0, 1)}***${dName.slice(-1)}`
         return `${cLocal}@${cDomain}${dExt}`
      }
   )
}

export const run: PluginDefinition[] = [
   {
      usage: ['checkupdate'],
      hidden: ['cu'],
      category: 'owner',
      async: async (m, { client }) => {
         try {
            await client.sendReact(m.chat, '🕒', m.key)

            const [{ stdout: rawLog }, { stdout: statusOutput }] = await Promise.all([
               execFileAsync('git', ['log', '-1', '--stat'], { timeout: GIT_TIMEOUT_MS }),
               execFileAsync('git', ['status', '-s'], { timeout: GIT_TIMEOUT_MS })
            ])

            const logOutput = censorTextEmail(rawLog).trim()
            let message = `❌ *LATEST UPDATE*\n\n${logOutput}`

            if (statusOutput.trim()) {
               message += `\n\n❌ *LOCAL CHANGES*\n\n${statusOutput.trim()}`
            }

            await client.reply(m.chat, truncateOutput(message), m)
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      owner: true
   },
   {
      usage: ['checkpending'],
      hidden: ['cp'],
      category: 'owner',
      async: async (m, { client }) => {
         try {
            await client.sendReact(m.chat, '🕒', m.key)

            await execFileAsync('git', ['fetch'], { timeout: GIT_TIMEOUT_MS })
            const { stdout: rawLog } = await execFileAsync(
               'git',
               ['log', 'HEAD..FETCH_HEAD', '--stat'],
               { timeout: GIT_TIMEOUT_MS }
            )

            if (!rawLog || rawLog.trim() === '') {
               return client.reply(
                  m.chat,
                  '✅ Repository is already up to date. There are no pending updates to pull.',
                  m
               )
            }

            const logOutput = censorTextEmail(rawLog).trim()
            await client.reply(m.chat, truncateOutput(`❌ *PENDING UPDATES*\n\n${logOutput}`), m)
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      owner: true
   }
]
