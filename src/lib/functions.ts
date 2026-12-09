import fs from 'node:fs'
import fsPromise from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Utils } from '@neoxr/zapo'
import chalk from 'chalk'
import { format } from 'date-fns'
import type { GroupMemberRecord } from '../types/bot.js'

const SOCMED_PATTERNS: readonly RegExp[] = [
   /^(?:https?:\/\/(web\.|www\.|m\.)?(facebook|fb)\.(com|watch)\S+)?$/,
   /^(?:https?:\/\/)?(?:www\.)?(?:instagram\.com\/)(?:tv\/|p\/|reel\/)(?:\S+)?$/,
   /^(?:https?:\/\/)?(?:www\.)?(?:instagram\.com\/)(?:stories\/)(?:\S+)?$/,
   /^(?:https?:\/\/)?(?:www\.)?(?:instagram\.com\/)(?:s\/)(?:\S+)?$/,
   /^(?:https?:\/\/)?(?:www\.)?(?:mediafire\.com\/)(?:\S+)?$/,
   /pin(?:terest)?(?:\.it|\.com)/,
   /^(?:https?:\/\/)?(?:(?:www\.|vt\.|vm\.|t\.)?tiktok\.com|(?:www\.)?tt\.site)\/(?:\S+)?$/,
   /http(?:s)?:\/\/(?:www\.|mobile\.)?twitter\.com\/([a-zA-Z0-9_]+)/,
   /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?youtu\.?be(?:\.com)?\/?.*(?:watch|embed)?(?:.*v=|v\/|\/)([\w\-_]+)&?/,
   /^(?:https?:\/\/)?(?:podcasts\.)?(?:google\.com\/)(?:feed\/)(?:\S+)?$/
]

const SKIPPED_HITSTAT_COMMANDS = /^(?:bot|help|menu|stat|hitstat|hitdaily)$/

Utils.socmed = (url: string): boolean => {
   if (!url) return false
   const isTikTok = /tiktok/i.test(url)
   return SOCMED_PATTERNS.some((pattern) =>
      isTikTok ? Boolean(url.match(pattern)) && !/tiktoklite/is.test(url) : Boolean(url.match(pattern))
   )
}

Utils.greeting = (): string => {
   const hour = parseInt(format(Date.now(), 'HH'), 10)
   if (hour >= 18) return 'Good Night'
   if (hour >= 11) return 'Good Afternoon'
   if (hour > 6) return 'Good Morning'
   if (hour >= 3) return 'Good Evening'
   return "Don't forget to sleep"
}

Utils.example = (isPrefix: string, command: string, args: string): string => {
   return `• ${Utils.texted('bold', 'Example')} : ${isPrefix + command} ${args}`
}

Utils.igFixed = (url: string): string => {
   const count = url.split('/')
   if (count.length === 7) {
      const username = count[3]
      const destruct = Utils.removeItem(count, username)
      return destruct.join('/')
   }
   return url
}

Utils.getFolderSize = async (folderPath: string): Promise<number> => {
   let totalSize = 0

   async function calculateSize(dir: string): Promise<void> {
      const entries = await fsPromise.readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
         const entryPath = path.join(dir, entry.name)
         if (entry.isFile()) {
            const stats = await fsPromise.stat(entryPath)
            totalSize += stats.size
         } else if (entry.isDirectory()) {
            await calculateSize(entryPath)
         }
      }
   }

   try {
      await calculateSize(folderPath)
   } catch {
      return totalSize
   }
   return totalSize
}

Utils.watchThisFile = (
   filePath: string,
   callback: (mod: Record<string, unknown>) => void
): (() => void) => {
   const fileUrl = pathToFileURL(filePath).href
   let debounceTimer: NodeJS.Timeout | null = null

   const loadModule = async (): Promise<void> => {
      try {
         const mod = (await import(`${fileUrl}?update=${Date.now()}`)) as Record<string, unknown>
         callback(mod)
      } catch (error) {
         const message = error instanceof Error ? error.message : String(error)
         console.error(
            chalk.redBright.bold('[ ERROR ]'),
            format(new Date(), 'dd/MM/yyyy HH:mm:ss'),
            `~ Failed to reload ${filePath}:`,
            message
         )
      }
   }

   void loadModule()

   const watcher = fs.watch(filePath, (eventType) => {
      if (eventType !== 'change') return
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
         debounceTimer = null
         console.log(
            chalk.magenta.bold('[ RELOAD ]'),
            format(new Date(), 'dd/MM/yyyy HH:mm:ss'),
            chalk.bold(`~ File reloaded: ${filePath}`)
         )
         void loadModule()
      }, 150)
      debounceTimer.unref()
   })

   watcher.on('error', (error) => {
      console.error(
         chalk.redBright.bold('[ ERROR ]'),
         format(new Date(), 'dd/MM/yyyy HH:mm:ss'),
         `~ Watcher error for ${filePath}:`,
         error.message
      )
   })

   return () => {
      if (debounceTimer) {
         clearTimeout(debounceTimer)
         debounceTimer = null
      }
      watcher.close()
   }
}

Utils.hitstat = (cmd: string, who: string): void => {
   try {
      if (SKIPPED_HITSTAT_COMMANDS.test(cmd)) return
      if (typeof global.db === 'undefined') return
      if (!global.db.statistic) global.db.statistic = {}

      const sender = who.split('@')[0] ?? ''
      const now = Date.now()
      const existing = global.db.statistic[cmd]

      if (!existing) {
         global.db.statistic[cmd] = {
            hitstat: 1,
            today: 1,
            lasthit: now,
            sender
         }
      } else {
         existing.hitstat += 1
         existing.today += 1
         existing.lasthit = now
         existing.sender = sender
      }
   } catch {
      // Ignore stat tracking errors so command execution continues.
   }
}

Utils.getMemberBySender = (
   members: Record<string, GroupMemberRecord>,
   sender: string
): GroupMemberRecord | null => {
   if (!sender || !members) return null
   if (members[sender]) return members[sender]

   return (
      Object.values(members).find(
         (member) => member.jid === sender || member.lid === sender
      ) ?? null
   )
}
