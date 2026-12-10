import { models } from '../../lib/models.js'
import type { GroupRecord, PluginDefinition } from '../../types/bot.js'

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function isPlainObject(item: unknown): item is Record<string, unknown> {
   return Boolean(item && typeof item === 'object' && !Array.isArray(item))
}

function safeClone<T>(data: T): T {
   if (data === undefined || data === null) return data
   try {
      return structuredClone(data)
   } catch {
      return JSON.parse(JSON.stringify(data)) as T
   }
}

function validateSchema(target: Record<string, unknown>, source: Record<string, unknown>): void {
   for (const key of Object.keys(source)) {
      if (FORBIDDEN_KEYS.has(key)) continue
      const sourceVal = source[key]
      const targetVal = target[key]

      if (isPlainObject(sourceVal)) {
         if (!isPlainObject(targetVal)) {
            target[key] = safeClone(sourceVal)
         } else {
            validateSchema(targetVal, sourceVal)
         }
      } else if (targetVal === undefined || targetVal === null) {
         target[key] = safeClone(sourceVal)
      }
   }
}

function syncCollection(collection: unknown, schema: Record<string, unknown>): number {
   if (!collection) return 0
   let count = 0

   const processItem = (item: unknown): void => {
      if (!isPlainObject(item)) return
      validateSchema(item, schema)
      count++
   }

   if (Array.isArray(collection)) {
      collection.forEach(processItem)
   } else if (collection instanceof Map) {
      collection.forEach(processItem)
   } else if (isPlainObject(collection)) {
      Object.values(collection).forEach(processItem)
   }

   return count
}

export const run: PluginDefinition = {
   usage: ['fixdb'],
   category: 'owner',
   async: async (m, { client, setting }) => {
      try {
         const modelUser = models.users as Record<string, unknown>
         const modelGroup = models.groups as Record<string, unknown>
         const modelChat = models.chats as Record<string, unknown>
         const modelSetting = models.setting as unknown as Record<string, unknown>
         const modelMember = models.member as Record<string, unknown>

         let gCount = 0
         let mCount = 0

         const syncGroupItem = (group: unknown): void => {
            if (!isPlainObject(group)) return
            validateSchema(group, modelGroup)
            gCount++

            const typedGroup = group as Partial<GroupRecord>
            if (isPlainObject(typedGroup.member)) {
               for (const [memberJid, memberData] of Object.entries(typedGroup.member)) {
                  if (FORBIDDEN_KEYS.has(memberJid) || !isPlainObject(memberData)) continue
                  validateSchema(memberData, modelMember)
                  if (!memberData.jid) memberData.jid = memberJid
                  mCount++
               }
            }
         }

         const groups = global.db?.groups as unknown
         if (Array.isArray(groups)) {
            groups.forEach(syncGroupItem)
         } else if (groups instanceof Map) {
            groups.forEach(syncGroupItem)
         } else if (isPlainObject(groups)) {
            Object.values(groups).forEach(syncGroupItem)
         }

         const uCount = syncCollection(global.db?.users, modelUser)
         const cCount = syncCollection(global.db?.chats, modelChat)

         if (isPlainObject(setting)) {
            validateSchema(setting, modelSetting)
         }

         if (global.db) {
            const modelRpg = models.rpg as unknown as Record<string, unknown>
            if (!isPlainObject(global.db.rpg)) {
               global.db.rpg = safeClone(models.rpg)
            } else {
               validateSchema(global.db.rpg as unknown as Record<string, unknown>, modelRpg)
            }
         }

         let summary = '✅ *Database successfully synchronized* :\n\n'
         summary += `┌  ◦  Users : ${uCount}\n`
         summary += `│  ◦  Groups : ${gCount} (${mCount} Members)\n`
         summary += `│  ◦  Chats : ${cCount}\n`
         summary += '└  ◦  Settings : Updated'

         await m.reply(summary)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
