import type { BotConfig, ZapoMessage } from '../types/bot.js'
import init from './init.js'
import { models } from './models.js'

export default function schema(m: ZapoMessage, config: BotConfig): void {
   const user = global.db.users.find(v => v.jid === m.sender)
   if (user) {
      init.execute(user, models.users, {
         lid: m.isGroup ? (m.key?.participant ?? null) : m.chat,
         name: m.pushName,
         limit: config.limit
      })
   } else {
      global.db.users.push({
         ...init.getModel(models.users),
         jid: m.sender,
         lid: m.isGroup ? (m.key?.participant ?? null) : m.chat,
         name: m.pushName,
         limit: config.limit
      })
   }

   if (m.isGroup) {
      const group = global.db.groups.find(v => v.jid === m.chat)
      if (group) {
         init.execute(group, models.groups)
      } else {
         global.db.groups.push({
            jid: m.chat,
            ...init.getModel(models.groups)
         })
      }
   }

   const chat = global.db.chats.find(v => v.jid === m.chat)
   if (chat) {
      init.execute(chat, models.chats)
   } else {
      global.db.chats.push({
         jid: m.chat,
         ...init.getModel(models.chats)
      })
   }

   if (!global.db.setting || Object.keys(global.db.setting).length === 0) {
      global.db.setting = init.getModel(models.setting)
   } else {
      init.execute(global.db.setting, models.setting)
   }

   if (!global.db.rpg || Object.keys(global.db.rpg).length === 0) {
      global.db.rpg = init.getModel(models.rpg)
   } else {
      init.execute(global.db.rpg as unknown as Record<string, unknown>, models.rpg as unknown as Record<string, unknown>)
   }
}
