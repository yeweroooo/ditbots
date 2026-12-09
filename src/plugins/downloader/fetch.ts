import fs from 'node:fs/promises'
import { assertSafePublicUrl, sanitizeFilename, truncateOutput } from '../../lib/security.js'
import type { PluginDefinition } from '../../types/bot.js'

const GITHUB_SEGMENT_RE = /^[a-zA-Z0-9_.-]+$/

function isValidGithubSegment(segment: string): boolean {
   return GITHUB_SEGMENT_RE.test(segment) && segment !== '.' && segment !== '..'
}

export const run: PluginDefinition = {
   usage: ['fetch'],
   hidden: ['get'],
   use: 'link',
   category: 'downloader',
   async: async (m, { client, args, isPrefix, command, Config, Utils, limitter }) => {
      try {
         const [url] = args
         if (!url) {
            return client.reply(
               m.chat,
               Utils.example(
                  isPrefix,
                  command,
                  'https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip'
               ),
               m
            )
         }

         let parsedUrl: URL
         try {
            parsedUrl = await assertSafePublicUrl(url)
         } catch (err) {
            const message = err instanceof Error ? err.message : 'Invalid or blocked URL.'
            return client.reply(m.chat, Utils.texted('bold', `❌ ${message}`), m)
         }

         await client.sendReact(m.chat, '🕒', m.key)

         const hostname = parsedUrl.hostname.toLowerCase()
         if (hostname === 'github.com' || hostname === 'www.github.com') {
            const segments = parsedUrl.pathname.split('/').filter(Boolean)
            if (segments.length >= 2) {
               const user = segments[0]
               const repo = segments[1].replace(/\.git$/i, '')
               if (!isValidGithubSegment(user) || !isValidGithubSegment(repo)) {
                  return client.reply(m.chat, Utils.texted('bold', '❌ Invalid GitHub repository path.'), m)
               }

               const zipball = `https://api.github.com/repos/${user}/${repo}/zipball`
               await assertSafePublicUrl(zipball)
               await client.sendFile(m.chat, zipball, `${sanitizeFilename(repo, 'repo')}.zip`, '', m)
               limitter()
               return
            }
         }

         const response = await Utils.getFile(parsedUrl.href)
         try {
            if (!response.status) {
               return client.reply(m.chat, `❌ ${response.msg || 'Failed to fetch the file.'}`, m)
            }

            const chSize = Utils.sizeLimit(response.size, Config.max_upload)
            if (chSize.oversize) {
               return client.reply(
                  m.chat,
                  `💀 File size (${response.size}) exceeds the maximum limit, cannot download the file.`,
                  m
               )
            }

            const buffer = await fs.readFile(response.file)

            if (/json/i.test(response.mime)) {
               let formatted: string
               try {
                  const parsedJson: unknown = JSON.parse(buffer.toString('utf-8'))
                  formatted = Utils.jsonFormat(parsedJson)
               } catch {
                  formatted = buffer.toString('utf-8')
               }
               await m.reply(truncateOutput(formatted))
               limitter()
               return
            }

            if (/text/i.test(response.mime)) {
               await m.reply(truncateOutput(buffer.toString('utf-8')))
               limitter()
               return
            }

            await client.sendFile(m.chat, buffer, '', '', m)
            limitter()
         } finally {
            if (response.file) {
               await fs.unlink(response.file).catch(() => {})
            }
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
