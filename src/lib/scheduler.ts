import bytes from 'bytes'
import fsPromise from 'node:fs/promises'
import path from 'node:path'
import cron, { type ScheduledTask } from 'node-cron'
import type { BotConfig, SystemAdapter, ZapoSocket } from '../types/bot.js'
import { models } from './models.js'
import { sanitizeFilename } from './security.js'

export interface BotSchedulerOptions {
   config: BotConfig
   system: SystemAdapter
   getSocket: () => ZapoSocket | null
}

export class BotScheduler {
   private readonly config: BotConfig
   private readonly system: SystemAdapter
   private readonly getSocket: () => ZapoSocket | null
   private tasks: ScheduledTask[] = []
   private ramInterval: NodeJS.Timeout | null = null

   constructor(options: BotSchedulerOptions) {
      this.config = options.config
      this.system = options.system
      this.getSocket = options.getSocket
   }

   start(): void {
      this.stop()

      const timezone = process.env.TZ || 'Asia/Jakarta'

      const dailyResetTask = cron.schedule(
         '0 0 * * *',
         () => {
            if (!global.db) return
            global.db.setting.lastReset = Date.now()
            for (const user of global.db.users) {
               if (user.limit < this.config.limit && !user.premium) {
                  user.limit = this.config.limit
               }
            }
            for (const prop of Object.values(global.db.statistic || {})) {
               prop.today = 0
            }
         },
         { scheduled: true, timezone }
      )

      const dailyBackupTask = cron.schedule(
         '0 12 * * *',
         async () => {
            try {
               const sock = this.getSocket()
               if (!sock || !global?.db?.setting?.autobackup || !this.config.owner) return

               const data = await this.system.proxy.backup(models.structure, this.config.database)
               const now = new Intl.DateTimeFormat('en-CA', {
                  timeZone: timezone,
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

               const filename = sanitizeFilename(`${this.config.database}-${now}.json`, 'backup.json')
               const tempDir = path.resolve('./temp')
               await fsPromise.mkdir(tempDir, { recursive: true })
               const filePath = path.join(tempDir, filename)

               await fsPromise.writeFile(filePath, data, 'utf-8')
               try {
                  const buffer = await fsPromise.readFile(filePath)
                  await sock.sendFile(`${this.config.owner}@s.whatsapp.net`, buffer, filename, '', null)
               } finally {
                  await fsPromise.unlink(filePath).catch(() => {})
               }
            } catch (error) {
               console.error('[SCHEDULER] Auto-backup failed:', error)
            }
         },
         { scheduled: true, timezone }
      )

      this.tasks.push(dailyResetTask, dailyBackupTask)

      const ramLimitBytes = this.config.ram_limit ? bytes(this.config.ram_limit) : null
      if (ramLimitBytes && ramLimitBytes > 0) {
         this.ramInterval = setInterval(() => {
            if (process.memoryUsage().rss >= ramLimitBytes) {
               this.stop()
               process.send?.('reset')
            }
         }, 60_000)
         this.ramInterval.unref()
      }
   }

   stop(): void {
      for (const task of this.tasks) {
         task.stop()
      }
      this.tasks = []

      if (this.ramInterval) {
         clearInterval(this.ramInterval)
         this.ramInterval = null
      }
   }
}
