import { hasRpgProgress } from '../../lib/rpg/economy.js'
import type { PluginDefinition } from '../../types/bot.js'

const CLEAR_DB_TIMER_KEY = Symbol.for('ditbots.clearDbTimer')
const THREE_DAYS_MS = 86_400_000 * 3

function pruneInPlace<T>(collection: T[], shouldRemove: (item: T) => boolean): void {
   // Mutate in place to preserve the DatabaseCollection wrapper methods attached by @neoxr/store.
   for (let i = collection.length - 1; i >= 0; i--) {
      if (shouldRemove(collection[i])) {
         collection.splice(i, 1)
      }
   }
}

export const run: PluginDefinition = {
   async: async (m, { client }) => {
      try {
         const holder = globalThis as Record<symbol, NodeJS.Timeout | undefined>
         if (!holder[CLEAR_DB_TIMER_KEY]) {
            const timer = setInterval(() => {
               if (!global.db) return
               const now = Date.now()

               pruneInPlace(global.db.users, (v) => {
                  const lastActive = v.lastseen || v.usebot || 0
                  return (
                     lastActive > 0 &&
                     now - lastActive > THREE_DAYS_MS &&
                     !v.premium &&
                     !v.banned &&
                     !hasRpgProgress(v) &&
                     (v.point ?? 0) < 1_000_000
                  )
               })

               pruneInPlace(global.db.chats, (v) => now - v.lastseen > THREE_DAYS_MS)
               pruneInPlace(global.db.groups, (v) => now - v.activity > THREE_DAYS_MS)
            }, 60_000)

            timer.unref()
            holder[CLEAR_DB_TIMER_KEY] = timer
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false
}
