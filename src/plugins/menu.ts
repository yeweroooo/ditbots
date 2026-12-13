import fs from 'node:fs'
import fsPromise from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Version } from '@neoxr/zapo'
import { fetchDynamicScenery16x9 } from '../lib/scenery.js'
import type { PluginDefinition, PluginExport } from '../types/bot.js'

interface PackageManifest {
   dependencies?: Record<string, string>
}

function readPackageManifest(): PackageManifest {
   const candidates = [
      new URL('../../package.json', import.meta.url),
      pathToFileURL(path.resolve('./package.json'))
   ]
   for (const target of candidates) {
      try {
         return JSON.parse(fs.readFileSync(target, 'utf-8')) as PackageManifest
      } catch {
         // Fall back when executed outside standard src/dist depth.
      }
   }
   return {}
}

function toRunList(run: PluginExport | undefined): PluginDefinition[] {
   if (!run) return []
   return Array.isArray(run) ? run : [run]
}

function resolveMediaSource(value: string): string | Buffer {
   return value
      ? value.startsWith('http://') || value.startsWith('https://')
         ? value
         : Buffer.from(value, 'base64')
      : Buffer.alloc(0)
}

const library = readPackageManifest()

export interface MenuPluginDeps {
   fetchThumbnail?: () => Promise<Buffer | null>
}

export function createMenuPlugin(deps: MenuPluginDeps = {}): PluginDefinition {
   const fetchThumbnail = deps.fetchThumbnail ?? fetchDynamicScenery16x9

   return {
      usage: ['menu', 'help', 'command'],
   async: async (m, {
      client,
      text,
      isPrefix,
      command,
      setting,
      system,
      plugins,
      Config,
      Utils
   }) => {
      try {
         let localSize = ''
         if (system.name === 'Local') {
            try {
               const stats = await fsPromise.stat(`./${Config.database}.json`)
               localSize = String(await Utils.formatSize(stats.size))
            } catch {
               localSize = ''
            }
         }

         const message = setting.msg
            .replace('+tag', `@${m.sender.replace(/@.+/g, '')}`)
            .replace('+name', m.pushName || '')
            .replace('+module', Version)
            .replace('+greeting', Utils.greeting())
            .replace('+db', system.name === 'Local' ? `Local (${localSize})` : system.name)
            .replace('+version', (library.dependencies?.['zapo-js'] ?? '').replace(/[\^~]/g, ''))

         const hiddenSet = new Set((setting.hidden ?? []).map((c) => c.toLowerCase()))
         const categories: Record<string, PluginDefinition[]> = {}

         for (const plugin of Object.values(plugins)) {
            for (const entry of toRunList(plugin?.run)) {
               if (!entry.usage || !entry.category) continue
               const cat = entry.category.toLowerCase()
               if (hiddenSet.has(cat)) continue
               if (!categories[cat]) categories[cat] = []
               categories[cat].push(entry)
            }
         }

         const formatCommands = (categoryName: string): string => {
            const entries = categories[categoryName.toLowerCase()]
            if (!entries?.length) return ''

            const commands: Array<{ usage: string; use: string }> = []
            for (const entry of entries) {
               if (!entry.usage) continue
               const usages = Array.isArray(entry.usage) ? entry.usage : [entry.usage]
               const useText = entry.use ? Utils.texted('bold', entry.use) : ''
               for (const usage of usages) {
                  commands.push({ usage, use: useText })
               }
            }

            commands.sort((a, b) => a.usage.localeCompare(b.usage))
            return commands
               .map((v, i) => {
                  if (i === 0) return `┌  ◦  ${isPrefix + v.usage} ${v.use}`
                  if (i === commands.length - 1) return `└  ◦  ${isPrefix + v.usage} ${v.use}`
                  return `│  ◦  ${isPrefix + v.usage} ${v.use}`
               })
               .join('\n')
         }

         const style = setting.style

         if ((style === 1 || style === 2) && text) {
            const print = formatCommands(text.trim())
            if (!print) return
            return await m.reply(print)
         }

         const dynamicThumb = await fetchThumbnail().catch(() => null)
         const fallbackThumb = setting.cover
            ? Utils.isUrl(setting.cover)
               ? setting.cover
               : resolveMediaSource(setting.cover)
            : undefined
         const thumbnail = dynamicThumb ?? fallbackThumb
         const icon = setting.icon
            ? Utils.isUrl(setting.icon)
               ? setting.icon
               : resolveMediaSource(setting.icon)
            : null

         if (style === 1) {

            const keys = Object.keys(categories).sort()
            let print = `${message}\n${String.fromCharCode(8206).repeat(4001)}\n`

            print += keys
               .map((v, i) => {
                  if (i === 0) return `┌  ◦  ${isPrefix + command} ${v}`
                  if (i === keys.length - 1) return `└  ◦  ${isPrefix + command} ${v}`
                  return `│  ◦  ${isPrefix + command} ${v}`
               })
               .join('\n')

            await client.sendMessageModify(m.chat, `${print}\n\n${global.footer}`, m, {
               largeThumb: true,
               ratio: 'landscape',
               thumbnail,
               url: setting.link,
               icon
            })
            return
         }

         if (style === 2) {

            const keys = Object.keys(categories).sort()
            const sections: Array<{
               highlight_label?: string
               rows: Array<{ title: string; description: string; id: string }>
            }> = []

            for (const v of keys) {
               const count = categories[v].reduce(
                  (total, entry) =>
                     total + (Array.isArray(entry.usage) ? entry.usage.length : entry.usage ? 1 : 0),
                  0
               )
               sections.push({
                  ...(/download|conver|util|rpg/i.test(v) ? { highlight_label: 'Popular' } : {}),
                  rows: [{
                     title: Utils.ucword(v),
                     description: `Total ${count} commands`,
                     id: `${isPrefix + command} ${v}`
                  }]
               })
            }

            const buttons = [{
               name: 'single_select',
               buttonParamsJson: JSON.stringify({
                  title: 'Tap Here!',
                  sections
               })
            }]

            await client.replyButton(m.chat, buttons, m, {
               title: global.header,
               content: message,
               footer: global.footer,
               v2: true,
               type: 'interactive',
               media: thumbnail
            })
            return
         }

         const keys = Object.keys(categories).sort()
         let print = `${message}\n${String.fromCharCode(8206).repeat(4001)}`

         for (const k of keys) {
            const formatted = formatCommands(k)
            if (!formatted) continue
            print += `\n\n –  *${k.toUpperCase().split('').join(' ')}*\n\n`
            print += formatted
         }

         await client.sendMessageModify(m.chat, `${print}\n\n${global.footer}`, m, {
            largeThumb: true,
            type: 'preview-link',
            ratio: 'landscape',
            thumbnail,
            url: setting.link,
            icon
         })
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
   }
}

export const run: PluginDefinition = createMenuPlugin()
