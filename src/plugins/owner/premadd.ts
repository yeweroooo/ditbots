import type { PluginDefinition, ZapoMessage, ZapoSocket, ZapoUtilsExtended } from '../../types/bot.js'

interface ParsedDuration {
   ms: number
   value: number
   unitName: string
}

const UNIT_MULTIPLIERS: Record<string, { ms: number; singular: string; plural: string }> = {
   d: { ms: 86_400_000, singular: 'day', plural: 'days' },
   h: { ms: 3_600_000, singular: 'hour', plural: 'hours' },
   m: { ms: 60_000, singular: 'minute', plural: 'minutes' },
   s: { ms: 1_000, singular: 'second', plural: 'seconds' }
}

function parseDuration(input?: string): ParsedDuration | null {
   const trimmed = input?.trim()
   if (!trimmed) {
      return { ms: 86_400_000 * 30, value: 30, unitName: 'days' }
   }

   const match = trimmed.match(/^(\d+)([dhms])?$/)
   if (!match) return null

   const value = Number.parseInt(match[1], 10)
   if (!Number.isFinite(value) || value <= 0) return null

   const unitChar = match[2] ?? 'd'
   const unit = UNIT_MULTIPLIERS[unitChar] ?? UNIT_MULTIPLIERS.d
   const unitName = value === 1 ? unit.singular : unit.plural

   return { ms: value * unit.ms, value, unitName }
}

async function grantPremium(
   client: ZapoSocket,
   Utils: ZapoUtilsExtended,
   m: ZapoMessage,
   targetJid: string,
   duration: ParsedDuration,
   includeGameLimit: boolean
): Promise<unknown> {
   const jid = client.decodeJid(targetJid)
   const users = global.db.users.get(jid)
   if (!users) {
      return client.reply(m.chat, Utils.texted('bold', '❌ Could not find user data.'), m)
   }

   const now = Date.now()
   const isExtended = users.premium && users.expired > now

   users.limit += 1000
   if (includeGameLimit) {
      users.limit_game = (users.limit_game ?? 0) + 1000
   }
   users.expired = (isExtended ? users.expired : now) + duration.ms
   users.premium = true

   const tag = jid.replace(/@.+/, '')
   const message = isExtended
      ? `✅ Successfully added ${duration.value} ${duration.unitName} premium access for @${tag}.`
      : `✅ Successfully added @${tag} as a premium user for ${duration.value} ${duration.unitName}.`

   return client.reply(m.chat, Utils.texted('bold', message), m)
}

export const run: PluginDefinition = {
   usage: ['+prem'],
   use: 'mention or reply',
   category: 'owner',
   async: async (m, { client, args, text, isPrefix, command, Utils }) => {
      try {
         const [replyDuration, mentionDuration] = args

         if (m.quoted) {
            if (m.quoted.isBot) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ Cannot make the bot a premium user.'),
                  m
               )
            }

            const parsedDuration = parseDuration(replyDuration)
            if (!parsedDuration) {
               return client.reply(
                  m.chat,
                  Utils.texted(
                     'bold',
                     "❌ Invalid duration format. Use examples: '30d', '1h', '5m', '10s' or just a number for days."
                  ),
                  m
               )
            }

            return grantPremium(client, Utils, m, m.quoted.sender, parsedDuration, true)
         }

         if (m.mentionedJid?.length) {
            const parsedDuration = parseDuration(mentionDuration)
            if (!parsedDuration) {
               return client.reply(
                  m.chat,
                  Utils.texted(
                     'bold',
                     "❌ Invalid duration format. Use examples: '30d', '1h', '5m', '10s' or just a number for days."
                  ),
                  m
               )
            }

            return grantPremium(client, Utils, m, m.mentionedJid[0], parsedDuration, false)
         }

         if (text && /\|/.test(text)) {
            const [rawNumber = '', durationInput] = text.split('|')
            const trimmedNumber = rawNumber.trim()
            const normalizedNumber = trimmedNumber.startsWith('0')
               ? `62${trimmedNumber.slice(1).replace(/\D/g, '')}`
               : trimmedNumber.replace(/\D/g, '')

            if (!normalizedNumber) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ Number not registered on WhatsApp.'),
                  m
               )
            }

            const lookup = await client.onWhatsApp(normalizedNumber)
            const account = lookup?.[0]
            if (!account?.exists || !account.jid) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', '❌ Number not registered on WhatsApp.'),
                  m
               )
            }

            const parsedDuration = parseDuration(durationInput)
            if (!parsedDuration) {
               return client.reply(
                  m.chat,
                  Utils.texted(
                     'bold',
                     "❌ Invalid duration format for the duration input. Use examples: '30d', '1h', '5m', '10s' or just a number for days."
                  ),
                  m
               )
            }

            return grantPremium(client, Utils, m, account.jid, parsedDuration, false)
         }

         let teks = '• *Usage Example* :\n\n'
         teks += `${isPrefix + command} 6285xxxxx | 7d\n`
         teks += `${isPrefix + command} @0 12h\n`
         teks += `${isPrefix + command} 30m (reply to target's chat)\n`
         teks +=
            "\n_Duration format: Number followed by 'd' (days), 'h' (hours), 'm' (minutes), 's' (seconds)._"
         teks +=
            "\n_Examples: 30d, 1h, 5m, 10s. If only a number, it's considered days (e.g., 7 = 7 days). Default is 30d._"
         await client.reply(m.chat, teks, m)
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   owner: true
}
