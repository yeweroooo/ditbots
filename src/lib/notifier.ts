import { Utils } from '@neoxr/zapo'
import type { ZapoSocket } from '../types/bot.js'

const DAY_MS = 86_400_000

export default class Notifier {
   private readonly client: ZapoSocket
   private readonly verbose: boolean
   private recurringIntervalId: NodeJS.Timeout | null = null
   private checkingPremium = false

   constructor(client: ZapoSocket, verbose = false) {
      this.client = client
      this.verbose = verbose
   }

   private async checkPremiumAndRent(): Promise<void> {
      if (this.checkingPremium) return
      this.checkingPremium = true

      try {
         const data = global.db
         if (!data) return

         const now = Date.now()

         const premiumUsers = (data.users || [])
            .filter((v) => v.premium)
            .sort((a, b) => a.expired - b.expired)

         for (const user of premiumUsers) {
            try {
               const timeLeft = user.expired - now
               const daysLeft = Math.ceil(timeLeft / DAY_MS)

               if (daysLeft > 0 && daysLeft <= 3 && user.lastnotified !== daysLeft) {
                  if (data.setting.notifier) {
                     await this.client.reply(
                        user.jid,
                        Utils.texted('italic', `⚠ Your premium access will expire in ${daysLeft} day(s).`)
                     )
                     await Utils.delay(1000)
                  }
                  user.lastnotified = daysLeft
               } else if (daysLeft <= 0) {
                  Object.assign(user, {
                     premium: false,
                     expired: 0,
                     limit: 0,
                     lastnotified: 0
                  })
                  if (data.setting.notifier) {
                     await this.client.reply(
                        user.jid,
                        Utils.texted('italic', '⚠ Your premium package has expired.')
                     )
                     await Utils.delay(1000)
                  }
               }
            } catch (error) {
               if (this.verbose) {
                  console.error(`[NOTIFIER] Failed to check premium for user ${user.jid}:`, error)
               }
            }
         }

         const rentedGroups = (data.groups || [])
            .filter((v) => v.expired > 0)
            .sort((a, b) => a.expired - b.expired)

         for (const group of rentedGroups) {
            try {
               const timeLeft = group.expired - now
               const daysLeft = Math.ceil(timeLeft / DAY_MS)

               if (daysLeft > 0 && daysLeft <= 3 && group.lastnotified !== daysLeft) {
                  if (data.setting.notifier) {
                     const meta = await this.client.groupMetadata?.(group.jid).catch(() => null)
                     const participants = meta?.participants ?? []
                     await this.client.reply(
                        group.jid,
                        Utils.texted('italic', `⚠ Bot's active period for this group will expire in ${daysLeft} day(s).`),
                        null,
                        { mentions: participants.map((p) => p.id) }
                     )
                     await Utils.delay(1000)
                  }
                  group.lastnotified = daysLeft
               } else if (daysLeft <= 0) {
                  if (data.setting.notifier) {
                     const meta = await this.client.groupMetadata?.(group.jid).catch(() => null)
                     const participants = meta?.participants ?? []
                     await this.client.reply(
                        group.jid,
                        Utils.texted('italic', "⚠ Bot's active period for this group has expired."),
                        null,
                        { mentions: participants.map((p) => p.id) }
                     )
                     await Utils.delay(1000)
                  }

                  if (this.client.groupLeave) {
                     await this.client.groupLeave(group.jid).catch(() => {})
                  } else {
                     await this.client.group.leaveGroup(group.jid).catch(() => {})
                  }
                  Utils.removeItem(data.groups, group)
               }
            } catch (error) {
               if (this.verbose) {
                  console.error(`[NOTIFIER] Failed to check rent for group ${group.jid}:`, error)
               }
            }
         }
      } catch (error) {
         if (this.verbose) console.error('Error during premium/rent check:', error)
      } finally {
         this.checkingPremium = false
      }
   }

   start(recurringIntervalSec = 3600): void {
      this.stop()
      const runRecurringTasks = () => {
         void this.checkPremiumAndRent()
      }
      runRecurringTasks()
      this.recurringIntervalId = setInterval(runRecurringTasks, recurringIntervalSec * 1000)
      this.recurringIntervalId.unref()
      if (this.verbose) {
         console.log(`Premium/Rent check started, running every ${recurringIntervalSec} seconds.`)
      }
   }

   stop(): void {
      if (this.recurringIntervalId) {
         clearInterval(this.recurringIntervalId)
         this.recurringIntervalId = null
         if (this.verbose) console.log('Premium/Rent check stopped.')
      }
   }
}
