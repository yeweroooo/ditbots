import type { NeoxrApi } from '@neoxr/zapo'
import type { BotDatabase, StatusKey } from './bot.js'

declare global {
   var db: BotDatabase
   var Api: NeoxrApi
   var header: string
   var footer: string
   var status: Readonly<Record<StatusKey, string>>
}

export {}
