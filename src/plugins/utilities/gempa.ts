import { fetchSiputzxBmkg, type SiputzxBmkgData } from '../../lib/siputzx.js'
import type { PluginDefinition } from '../../types/bot.js'

export interface GempaPluginDeps {
   fetchGempa: () => Promise<SiputzxBmkgData | null>
}

export function createGempaPlugin(deps: Partial<GempaPluginDeps> = {}): PluginDefinition {
   const fetchGempa = deps.fetchGempa ?? (() => fetchSiputzxBmkg())

   return {
      usage: ['gempa'],
      category: 'utilities',
      async: async (m, { client, setting, limitter, Utils }) => {
         try {
            await client.sendReact(m.chat, '🕒', m.key)

            const data = await fetchGempa()
            if (!data) {
               return client.reply(m.chat, global.status.fail, m)
            }

            let caption = '乂  *E A R T H Q U A K E*\n\n'
            caption += `   ◦  *Latitude* : ${data.latitude}\n`
            caption += `   ◦  *Longitude* : ${data.longitude}\n`
            caption += `   ◦  *Magnitude* : ${data.magnitude}\n`
            caption += `   ◦  *Depth* : ${data.depth}\n`
            caption += `   ◦  *Time* : ${data.time}\n`
            caption += `   ◦  *Location* : ${data.location}\n`
            if (data.potential) caption += `   ◦  *Potential* : ${data.potential}\n`
            if (data.felt) caption += `   ◦  *Felt* : ${data.felt}\n`
            caption += `\n${global.footer}`

            const thumb = data.shakemapUrl
               ? await Utils.fetchAsBuffer(data.shakemapUrl).catch(() => null)
               : null
            const icon = setting.icon
               ? Utils.isUrl(setting.icon)
                  ? setting.icon
                  : Buffer.from(setting.icon, 'base64')
               : null

            await client.sendMessageModify(m.chat, caption, m, {
               largeThumb: true,
               type: 'preview-link',
               ratio: 'square',
               thumbnail: thumb,
               icon
            })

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

export const run: PluginDefinition = createGempaPlugin()
