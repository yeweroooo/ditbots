import { exec } from 'node:child_process'
import util from 'node:util'
import syntax from 'syntax-error'
import { truncateOutput } from '../lib/security.js'
import type { PluginDefinition } from '../types/bot.js'

export const run: PluginDefinition = {
   async: async (m, {
      client,
      body,
      ctx,
      plugins,
      isOwner,
      participants,
      Utils
   }) => {
      if (typeof body !== 'string' || !isOwner) return

      const trimmed = body.trim()
      const command = trimmed.split(/\s+/)[0]
      if (command !== '=>' && command !== '>' && command !== '$') return

      if (process.env.ENABLE_EVAL === 'false') {
         return await client.reply(m.chat, '❌ Eval is disabled.', m)
      }

      let text = trimmed.substring(command.length).trim()
      if (!text && m.quoted) {
         text = (m.quoted.text || m.quoted.body || m.quoted.conversation || '').trim()
      }
      if (!text) return

      // Direct eval keeps local handler bindings (m, client, ctx, plugins, participants, Utils) accessible.
      if (command === '=>') {
         try {
            const evL: unknown = await eval(`(async () => { return ${text} })()`)
            return await m.reply(truncateOutput(util.format(evL)))
         } catch (e) {
            const err = syntax(text)
            const errMsg = err ? `${Utils.texted('monospace', String(err))}\n\n` : ''
            return await m.reply(truncateOutput(errMsg + util.format(e)))
         }
      }

      if (command === '>') {
         try {
            const evL: unknown = await eval(`(async () => { ${text} })()`)
            const res = evL === undefined ? '✅ Success (No output)' : util.format(evL)
            return await m.reply(truncateOutput(res))
         } catch (e) {
            const err = syntax(text)
            const errMsg = err ? `${Utils.texted('monospace', String(err))}\n\n` : ''
            return await m.reply(truncateOutput(errMsg + util.format(e)))
         }
      }

      if (client.sendReact) {
         void client.sendReact(m.chat, '🕒', m.key).catch(() => {})
      }

      exec(text, { timeout: 30_000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
         let res = ''
         if (err) res += `${util.format(err)}\n\n`
         if (stderr) res += `${stderr}\n\n`
         if (stdout) res += stdout

         void m.reply(truncateOutput(res.trim() || '✅ Success (No output)')).catch(console.error)
      })
   },
   error: false,
   owner: true
}
