import fsPromise from 'node:fs/promises'
import type { PluginDefinition, ZapoSocket } from '../types/bot.js'

interface RelayStep {
   atMs: number
   node: unknown
}

interface RelayResponse {
   ok?: boolean
   status?: boolean
   error?: string
   message?: string
   msg?: string
   steps?: RelayStep[]
   data?: {
      steps?: RelayStep[]
   }
}

interface RegistrationInfoRecord {
   registrationId?: number
   identityKeyPair?: Record<string, unknown>
   [key: string]: unknown
}

function encodeBytes(value: unknown): unknown {
   if (value instanceof Uint8Array) {
      return { $b64: Buffer.from(value).toString('base64') }
   }
   if (Array.isArray(value)) {
      return value.map(encodeBytes)
   }
   if (value && typeof value === 'object') {
      return Object.fromEntries(
         Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, encodeBytes(v)])
      )
   }
   return value
}

function decodeBytes(value: unknown): unknown {
   if (Array.isArray(value)) {
      return value.map(decodeBytes)
   }
   if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>
      if (typeof obj.$b64 === 'string' && Object.keys(obj).length === 1) {
         return new Uint8Array(Buffer.from(obj.$b64, 'base64'))
      }
      return Object.fromEntries(
         Object.entries(obj).map(([k, v]) => [k, decodeBytes(v)])
      )
   }
   return value
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function resolveDefaultImage(fallbackCover: string): Promise<Buffer | string> {
   try {
      return await fsPromise.readFile(new URL('../../media/image/default.jpg', import.meta.url))
   } catch {
      return fallbackCover
   }
}

async function sPR(
   wpKey: string,
   creds: NonNullable<ReturnType<ZapoSocket['getCredentials']>>,
   registrationInfo: RegistrationInfoRecord,
   payload: Record<string, unknown>
): Promise<{ steps?: RelayStep[] }> {
   const endpoint = 'https://whatsapp-payload.pages.dev/api/relay'

   const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
         'content-type': 'application/json',
         'x-api-key': wpKey
      },
      body: JSON.stringify({
         identity: encodeBytes({
            meJid: creds.meJid,
            meLid: creds.meLid,
            signedIdentity: creds.signedIdentity,
            registrationInfo
         }),
         ...payload
      }),
      signal: AbortSignal.timeout(30_000)
   })

   const json = (await res.json().catch(() => ({}))) as RelayResponse
   if (!res.ok || !(json.ok ?? json.status)) {
      throw new Error(json.error ?? json.message ?? json.msg ?? `Relay error (${res.status})`)
   }

   return json.data ?? json
}

async function sendSteps(client: ZapoSocket, steps: readonly RelayStep[]): Promise<void> {
   const start = Date.now()
   for (const step of [...steps].sort((a, b) => a.atMs - b.atMs)) {
      const wait = step.atMs - (Date.now() - start)
      if (wait > 0) await sleep(wait)
      await client.lowlevel.sendNode(decodeBytes(step.node))
   }
}

export const run: PluginDefinition = {
   usage: ['spr', 'sbpr', 'spr-media', 'sbpr-media'],
   category: 'relay',
   async: async (m, {
      client,
      text,
      isPrefix,
      command,
      participants,
      setting,
      isOwner,
      Utils
   }) => {
      try {
         if (!isOwner) {
            return await client.reply(m.chat, global.status.owner, m)
         }

         if (process.env.ENABLE_RELAY !== 'true') {
            return await client.reply(m.chat, '❌ Relay feature is disabled. Set ENABLE_RELAY=true to enable.', m)
         }

         const wpKey = process.env.WP_KEY?.trim()
         if (!wpKey) {
            throw new Error('Get an API key here: https://whatsapp-payload.pages.dev/')
         }

         const creds = client.getCredentials()
         if (!creds) {
            throw new Error('Client credentials are unavailable.')
         }

         const rawRegInfo = await client.options.store.session('default').signal.getRegistrationInfo()
         if (!rawRegInfo || typeof rawRegInfo !== 'object') {
            throw new Error('Registration info is unavailable.')
         }
         const registrationInfo = rawRegInfo as RegistrationInfoRecord

         const groupParticipants = participants.map((v) => ({ jid: v.id ?? v.lid }))
         let payload: Record<string, unknown> | null = null

         if (command === 'spr') {
            if (!text) return await m.reply(Utils.example(isPrefix, command, 'Hi'))

            await client.sendReact(m.chat, '🕒', m.key)

            payload = {
               groupJid: m.chat,
               targets: [m.sender],
               content: {
                  type: 'text',
                  text
               },
               groupMetadata: {
                  id: m.chat,
                  participants: groupParticipants
               },
               lidOnly: false,
               options: {
                  quote: m,
                  device: 'all'
               }
            }
         } else if (command === 'spr-media') {
            await client.sendReact(m.chat, '🕒', m.key)

            const defaultMedia = await resolveDefaultImage(setting.cover)
            const media = await client.waUpload(defaultMedia, { type: 'image' })

            payload = {
               groupJid: m.chat,
               targets: [m.sender],
               content: {
                  imageMessage: {
                     ...media,
                     caption: `Only you can see this message @${m.sender.replace(/@.+/, '')}`
                  }
               },
               groupMetadata: {
                  id: m.chat,
                  participants: groupParticipants
               },
               lidOnly: false,
               options: {
                  mentions: [m.sender],
                  quote: m,
                  device: 'all'
               }
            }
         } else if (command === 'sbpr') {
            await client.sendReact(m.chat, '🕒', m.key)

            const contents: Record<string, { type: string; text: string }> = {}
            const mentions: string[] = []

            participants.forEach((member, i) => {
               const targetJid = member.lid ?? member.id
               if (!targetJid) return
               mentions.push(targetJid)
               contents[targetJid] = {
                  type: 'text',
                  text: `Hi @${targetJid.replace(/@.+/, '')}, your position #${i + 1}`
               }
            })

            payload = {
               groupJid: m.chat,
               contents,
               groupMetadata: {
                  id: m.chat,
                  participants: groupParticipants
               },
               lidOnly: false,
               options: {
                  mentions,
                  device: 'all'
               }
            }
         } else if (command === 'sbpr-media') {
            await client.sendReact(m.chat, '🕒', m.key)

            const result = await Promise.all(
               participants.map(async (v) => {
                  const targetJid = v.lid ?? v.id
                  if (!targetJid || !client.profilePicture) return null
                  try {
                     const avatar = await client.profilePicture(targetJid)
                     if (!avatar || (typeof avatar === 'string' && /neoxr/.test(avatar))) return null
                     return {
                        avatar,
                        id: v.id,
                        lid: targetJid
                     }
                  } catch {
                     return null
                  }
               })
            )

            const validResult = result.filter((item): item is NonNullable<typeof item> => item !== null).slice(0, 50)
            const contents: Record<string, { imageMessage: Record<string, unknown> }> = {}

            await Promise.all(
               validResult.map(async (member) => {
                  const media = await client.waUpload(member.avatar, { type: 'image' })
                  const baseGreeting = `Hi @${member.lid.replace(/@.+/, '')} 👋`
                  const caption = setting.link ? `${baseGreeting}\n\n${setting.link}` : baseGreeting

                  contents[member.lid] = {
                     imageMessage: {
                        ...media,
                        caption
                     }
                  }
               })
            )

            payload = {
               groupJid: m.chat,
               contents,
               groupMetadata: {
                  id: m.chat,
                  participants: groupParticipants
               },
               lidOnly: false,
               options: {
                  mentions: validResult.map((v) => v.lid),
                  device: 'all'
               }
            }
         }

         if (!payload) return

         const response = await sPR(wpKey, creds, registrationInfo, payload)
         await sendSteps(client, response.steps ?? [])
         await m.react('✅')
      } catch (e) {
         console.error(e)
         const message = e instanceof Error ? e.message : String(e)
         await client.reply(m.chat, `❌ ${message}`, m)
      }
   },
   error: false,
   group: true,
   owner: true
}
