import fs from 'node:fs'
import type { ZapoSocket } from '../types/bot.js'

let cachedDefaultAvatar: Buffer | null = null

function getDefaultAvatar(): Buffer {
   if (!cachedDefaultAvatar) {
      cachedDefaultAvatar = fs.readFileSync('./media/image/default.jpg')
   }
   return cachedDefaultAvatar
}

export const bind = (client: ZapoSocket): void => {
   client.getName = (jid: string): string | null => {
      try {
         const data = global.db
         return data.users.get(client.decodeJid(jid))?.name ?? null
      } catch {
         return null
      }
   }

   client.profilePicture = async (jid: string): Promise<string | Buffer> => {
      const fallback = getDefaultAvatar()
      try {
         const picture = await client.profile.getProfilePicture(jid, 'image')
         return picture?.url ?? fallback
      } catch {
         return fallback
      }
   }
}

export default { bind }
