import { fetchSiputzxStatus, type SiputzxStatusResult } from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface CheckApiPluginDeps {
   fetchStatus: () => Promise<SiputzxStatusResult>
}

export function createCheckApiPlugin(deps: Partial<CheckApiPluginDeps> = {}): PluginDefinition {
   const fetchStatus = deps.fetchStatus ?? (() => fetchSiputzxStatus())

   return {
      usage: ['checkapi'],
      category: 'miscs',
      async: async (m, { client }) => {
         try {
            const status = await fetchStatus()

            let caption = '乂  *S I P U T Z X  A P I*\n\n'
            caption += `   ◦  *Status* : ${status.ok ? 'Online √' : 'Offline ×'}\n`
            caption += `   ◦  *Base URL* : ${status.baseUrl}\n`
            caption += `   ◦  *Auth* : No API Key Required\n`
            caption += `   ◦  *Latency* : ${status.latencyMs} ms\n`
            caption += `   ◦  *Endpoints* : ${status.endpointCount}\n`
            if (status.error) {
               caption += `   ◦  *Error* : ${status.error}\n`
            }
            caption += `\n${global.footer}`

            await client.reply(m.chat, caption, m)
         } catch (e) {
            console.error(e)
            await client.reply(m.chat, global.status.error, m)
         }
      },
      error: false
   }
}

export const run: PluginDefinition = createCheckApiPlugin()
