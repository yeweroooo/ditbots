import type { PluginDefinition, ZapoMessage } from '../../types/bot.js'

interface MessageAssociation {
   associationType?: number | string
   parentMessageKey?: { id?: string }
}

interface AlbumMeta {
   expectedImageCount?: number
   expectedVideoCount?: number
}

interface AssociationContainer {
   messageContextInfo?: { messageAssociation?: MessageAssociation }
   contextInfo?: { messageAssociation?: MessageAssociation }
   imageMessage?: { contextInfo?: { messageAssociation?: MessageAssociation } }
   videoMessage?: { contextInfo?: { messageAssociation?: MessageAssociation } }
}

interface RawMediaMessage extends Partial<ZapoMessage> {
   expectedVideoCount?: number
   messageTimestamp?: number
   key?: ZapoMessage['key'] & { timestamp?: number }
   messageContextInfo?: { messageAssociation?: MessageAssociation }
   contextInfo?: ZapoMessage['contextInfo'] & { messageAssociation?: MessageAssociation }
   message?: Record<string, unknown> & {
      albumMessage?: AlbumMeta
      messageContextInfo?: { messageAssociation?: MessageAssociation }
      contextInfo?: { messageAssociation?: MessageAssociation }
      imageMessage?: { contextInfo?: { messageAssociation?: MessageAssociation } }
      videoMessage?: { contextInfo?: { messageAssociation?: MessageAssociation } }
      viewOnceMessageV2?: { message?: Record<string, unknown> }
      viewOnceMessageV2Extension?: { message?: Record<string, unknown> }
      viewOnceMessage?: { message?: Record<string, unknown> }
      ephemeralMessage?: { message?: Record<string, unknown> }
   }
   msg?: ZapoMessage['msg'] & {
      albumMessage?: AlbumMeta
      messageContextInfo?: { messageAssociation?: MessageAssociation }
      imageMessage?: { contextInfo?: { messageAssociation?: MessageAssociation } }
      videoMessage?: { contextInfo?: { messageAssociation?: MessageAssociation } }
   }
}

interface AlbumResolution {
   rootId: string | undefined
   metaKnown: boolean
   totalExpected: number
   isComplete: boolean
   missing: { image: number; video: number }
   meta: AlbumMeta
   items: RawMediaMessage[]
   order: number[]
   fallbackStable?: boolean
}

type DownloadBufferFn = (
   msg: unknown,
   options?: { normalize?: boolean }
) => Promise<Buffer | null>

type SendStickerPackFn = (
   jid: string,
   pack: unknown,
   quoted?: ZapoMessage | null,
   options?: Record<string, unknown>
) => Promise<unknown>

async function retryUntil<T>(
   fn: (attempt: number) => Promise<{ ok: boolean; value: T }>,
   { retries = 5, delayMs = 800, factor = 1 } = {}
): Promise<T | null> {
   let lastResult: { ok: boolean; value: T } | null = null
   for (let attempt = 0; attempt <= retries; attempt++) {
      lastResult = await fn(attempt)
      if (lastResult?.ok) return lastResult.value

      if (attempt < retries) {
         const wait = delayMs * Math.pow(factor, attempt)
         await new Promise((resolve) => setTimeout(resolve, wait))
      }
   }
   return lastResult?.value ?? null
}

class AlbumResolver {
   private readonly allMsgs: RawMediaMessage[]
   private readonly byId = new Map<string, RawMediaMessage>()

   constructor(allMsgs: RawMediaMessage[] = []) {
      this.allMsgs = allMsgs
      for (const msg of allMsgs) {
         const id = msg.key?.id || msg.id
         if (id) this.byId.set(id, msg)
      }
   }

   static async resolveWithRetry(
      q: RawMediaMessage,
      targetId: string,
      loadMsgsFn: (attempt: number) => Promise<RawMediaMessage[]>,
      opts: { retries?: number; delayMs?: number; factor?: number } = {}
   ): Promise<AlbumResolution | null> {
      const { retries = 5, delayMs = 800, factor = 1 } = opts
      let lastCount = -1
      let stableRounds = 0

      return retryUntil(
         async (attempt) => {
            const allMsgs = await loadMsgsFn(attempt)
            const resolver = new AlbumResolver(allMsgs ?? [])
            const result = resolver.resolve(q, targetId)

            if (!result) return { ok: false, value: result }
            if (result.metaKnown && result.isComplete) return { ok: true, value: result }

            const count = result.items.length
            if (count === lastCount && count > 0) {
               stableRounds++
            } else {
               stableRounds = 0
            }
            lastCount = count

            // Wait for two stable polls before accepting an album whose root metadata is absent from store.
            const isLastAttempt = attempt >= retries
            if (!result.metaKnown && (stableRounds >= 2 || isLastAttempt) && count > 0) {
               return { ok: true, value: { ...result, isComplete: true, fallbackStable: true } }
            }

            return { ok: false, value: result }
         },
         { retries, delayMs, factor }
      )
   }

   static extractAssociation(m: RawMediaMessage | null | undefined): MessageAssociation | null {
      if (!m) return null
      const container = (m.message || m.msg || m) as AssociationContainer

      return (
         container.messageContextInfo?.messageAssociation ??
         container.contextInfo?.messageAssociation ??
         (m.contextInfo as { messageAssociation?: MessageAssociation } | undefined)?.messageAssociation ??
         (m.messageAssociation as MessageAssociation | undefined) ??
         container.imageMessage?.contextInfo?.messageAssociation ??
         container.videoMessage?.contextInfo?.messageAssociation ??
         null
      )
   }

   static getId(m: RawMediaMessage | null | undefined): string | null {
      return m?.key?.id ?? m?.id ?? null
   }

   static getMediaType(m: RawMediaMessage | null | undefined): 'image' | 'video' | null {
      const container = (m?.message || m?.msg || m || {}) as Record<string, unknown>
      const unwrapped = (
         (container.viewOnceMessageV2 as { message?: Record<string, unknown> } | undefined)?.message ||
         (container.viewOnceMessageV2Extension as { message?: Record<string, unknown> } | undefined)?.message ||
         (container.viewOnceMessage as { message?: Record<string, unknown> } | undefined)?.message ||
         (container.ephemeralMessage as { message?: Record<string, unknown> } | undefined)?.message ||
         container
      )

      if (unwrapped.imageMessage) return 'image'
      if (unwrapped.videoMessage) return 'video'
      if (m?.mtype === 'imageMessage') return 'image'
      if (m?.mtype === 'videoMessage') return 'video'
      return null
   }

   static isAlbumRoot(m: RawMediaMessage): boolean {
      return (
         m.mtype === 'albumMessage' ||
         Boolean(m.message?.albumMessage || m.msg?.albumMessage || m.albumMessage) ||
         m.expectedImageCount !== undefined
      )
   }

   static isAlbumMember(assoc: MessageAssociation | null): boolean {
      const type = assoc?.associationType
      return (type === 1 || type === 'ALBUM') && Boolean(assoc?.parentMessageKey?.id)
   }

   findMembersOf(rootId: string | undefined): RawMediaMessage[] {
      if (!rootId) return []
      const members: RawMediaMessage[] = []
      for (const msg of this.allMsgs) {
         const assoc = AlbumResolver.extractAssociation(msg)
         if (assoc?.parentMessageKey?.id === rootId && AlbumResolver.getMediaType(msg)) {
            members.push(msg)
         }
      }
      return members
   }

   buildRootMeta(rootMsg: RawMediaMessage | undefined): { meta: AlbumMeta; found: boolean } {
      const protoMeta = rootMsg?.message?.albumMessage || (rootMsg?.albumMessage as AlbumMeta | undefined)
      if (protoMeta) {
         return { meta: protoMeta, found: true }
      }
      if (rootMsg?.expectedImageCount !== undefined || rootMsg?.expectedVideoCount !== undefined) {
         return {
            meta: {
               expectedImageCount: rootMsg.expectedImageCount ?? 0,
               expectedVideoCount: rootMsg.expectedVideoCount ?? 0
            },
            found: true
         }
      }
      return { meta: { expectedImageCount: 0, expectedVideoCount: 0 }, found: false }
   }

   static dedupeById(list: RawMediaMessage[]): RawMediaMessage[] {
      const seen = new Set<string | RawMediaMessage>()
      const result: RawMediaMessage[] = []
      for (const msg of list) {
         const key = AlbumResolver.getId(msg) ?? msg
         if (seen.has(key)) continue
         seen.add(key)
         result.push(msg)
      }
      return result
   }

   static validateCompleteness(members: RawMediaMessage[], meta: AlbumMeta) {
      const expectedImage = meta.expectedImageCount || 0
      const expectedVideo = meta.expectedVideoCount || 0
      const expectedTotal = expectedImage + expectedVideo

      let actualImage = 0
      let actualVideo = 0
      for (const msg of members) {
         const type = AlbumResolver.getMediaType(msg)
         if (type === 'image') actualImage++
         else if (type === 'video') actualVideo++
      }

      return {
         isComplete: expectedTotal > 0 && members.length >= expectedTotal,
         expectedTotal,
         actualTotal: members.length,
         actualImage,
         actualVideo,
         missingImage: Math.max(0, expectedImage - actualImage),
         missingVideo: Math.max(0, expectedVideo - actualVideo)
      }
   }

   resolve(q: RawMediaMessage, targetId: string | undefined): AlbumResolution | null {
      if (!AlbumResolver.isAlbumRoot(q) && !AlbumResolver.getMediaType(q)) return null

      const assoc = AlbumResolver.extractAssociation(q)
      const asRoot = AlbumResolver.isAlbumRoot(q)
      const asMember = AlbumResolver.isAlbumMember(assoc)
      if (!asRoot && !asMember) return null

      const rootId = assoc?.parentMessageKey?.id || targetId
      const rootMsg = asRoot ? q : rootId ? this.byId.get(rootId) : undefined
      const { meta, found: metaKnown } = this.buildRootMeta(rootMsg)

      let members = this.findMembersOf(rootId)
      if (asMember && AlbumResolver.getMediaType(q)) members = [q, ...members]
      members = AlbumResolver.dedupeById(members)

      members.sort((a, b) => {
         const ta = a.messageTimestamp ?? a.key?.timestamp ?? 0
         const tb = b.messageTimestamp ?? b.key?.timestamp ?? 0
         return ta - tb
      })

      const validation = AlbumResolver.validateCompleteness(members, meta)

      return {
         rootId,
         metaKnown,
         totalExpected: validation.expectedTotal,
         isComplete: metaKnown && validation.isComplete,
         missing: { image: validation.missingImage, video: validation.missingVideo },
         meta,
         items: members,
         order: members.map((_, idx) => idx)
      }
   }
}

export const run: PluginDefinition = {
   usage: ['sticker'],
   hidden: ['s'],
   category: 'converter',
   async: async (m, { client, setting: exif, store, limitter, Utils }) => {
      try {
         const q = (m.quoted ?? m) as RawMediaMessage
         const mime = client.message.get(q as ZapoMessage)?.mimetype ?? ''
         const downloadBuffer = client.message.downloadBuffer.bind(client.message) as DownloadBufferFn
         const sendStickerPack = client.sendStickerPack.bind(client) as SendStickerPackFn

         if (q.mtype === 'albumMessage') {
            await client.sendReact(m.chat, '🕒', m.key)
            const allMsgs = (await store.loadMessages?.(m.chat, 250)) ?? []
            const result = new AlbumResolver(allMsgs as RawMediaMessage[]).resolve(q, q.id)

            if (!result?.items?.length) {
               return client.reply(
                  m.chat,
                  Utils.texted(
                     'bold',
                     "❌ Album message doesn't exist in the store. Reupload or forward it to generate the sticker pack."
                  ),
                  m
               )
            }

            const results = await Promise.all(
               result.items.map((item) => downloadBuffer(item.message, { normalize: true }))
            )
            const stickers = results
               .filter((buffer): buffer is Buffer => Boolean(buffer))
               .map((buffer) => ({ data: buffer }))

            await sendStickerPack(m.chat, stickers, m, {
               name: `Sticker by ${m.pushName || 'User'}`,
               publisher: exif.sk_author,
               description: `${stickers.length} Stickers`,
               cover: await Utils.fetchAsBuffer('./media/image/thumb.jpg'),
               exif: { packname: exif.sk_pack, author: exif.sk_author }
            })
            limitter()
            return
         }

         if (/image\/(jpe?g|png)|video/i.test(mime)) {
            const getAssoc = AlbumResolver.extractAssociation(q)
            if (getAssoc?.parentMessageKey?.id) {
               await client.sendReact(m.chat, '🕒', m.key)
               const result = await AlbumResolver.resolveWithRetry(
                  q,
                  getAssoc.parentMessageKey.id,
                  async () => ((await store.loadMessages?.(m.chat, 200)) ?? []) as RawMediaMessage[],
                  { retries: 30, delayMs: 1500 }
               )

               if (!result?.items?.length) {
                  return client.reply(
                     m.chat,
                     Utils.texted(
                        'bold',
                        "❌ Album message doesn't exist in the store. Reupload or forward it to generate the sticker pack."
                     ),
                     m
                  )
               }

               if (!result.metaKnown) {
                  await m.reply(
                     `⚠️ WARNING: Root album message was not found in store, using fallback stability: ${result.rootId ?? 'unknown'}`
                  )
               }

               if (result.isComplete) {
                  const items = result.items.filter(
                     (child) =>
                        AlbumResolver.getMediaType(child) === 'image' ||
                        AlbumResolver.getMediaType(child) === 'video'
                  )

                  const results = await Promise.all(
                     items.map(async (item) => {
                        try {
                           const buffer = await downloadBuffer(item.message, { normalize: true })
                           if (buffer) return buffer
                           return await downloadBuffer(item.message, { normalize: false })
                        } catch {
                           return await downloadBuffer(item.message, { normalize: false })
                        }
                     })
                  )

                  const stickers = results
                     .filter((buffer): buffer is Buffer => Boolean(buffer))
                     .map((buffer) => ({ data: buffer }))

                  await sendStickerPack(m.chat, stickers, m, {
                     name: `Sticker by ${m.pushName || 'User'}`,
                     publisher: exif.sk_author,
                     description: `${stickers.length} Stickers`,
                     cover: await Utils.fetchAsBuffer('./media/image/thumb.jpg'),
                     exif: { packname: exif.sk_pack, author: exif.sk_author }
                  })
                  limitter()
                  return
               }

               await m.reply(
                  `Album is incomplete after retry: missing ${result.missing.image} image(s), ${result.missing.video} video(s)`
               )
               return
            }

            let buffer: Buffer | null = null
            if (/image\/(jpe?g|png)/i.test(mime)) {
               await client.sendReact(m.chat, '🕒', m.key)
               buffer = await (q as ZapoMessage).download()
            } else if (/video/i.test(mime)) {
               await client.sendReact(m.chat, '🕒', m.key)
               const seconds = q.msg?.seconds ?? (q as { seconds?: number }).seconds ?? 0
               if (seconds > 10) {
                  return client.reply(m.chat, Utils.texted('bold', '❌ Maximum video duration is 10 seconds.'), m)
               }
               buffer = await (q as ZapoMessage).download()
            }

            if (!buffer) return client.reply(m.chat, global.status.wrong, m)

            await client.sendSticker(m.chat, buffer, m, {
               packname: exif.sk_pack,
               author: exif.sk_author
            })
            buffer = null
            await m.react('✅')
            limitter()
         }
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
