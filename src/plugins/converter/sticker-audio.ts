import { Converter } from '@neoxr/zapo'
import { proto, type Proto } from 'zapo-js'
import { BoundedTtlMap } from '../../lib/cache.js'
import type { PluginDefinition } from '../../types/bot.js'

const TTL_MS = 5 * 60 * 1000
const MAX_QUEUE_SIZE = 100
const MAX_SECONDS = 10

const queue = new BoundedTtlMap<string, { audio: Buffer }>({
   maxSize: MAX_QUEUE_SIZE,
   ttlMs: TTL_MS
})

function encodeVarint(value: number): number[] {
   const out: number[] = []
   let n = value
   while (n > 127) {
      out.push((n & 127) | 128)
      n >>>= 7
   }
   out.push(n)
   return out
}

// Encodes an embedded protobuf length-delimited field (WhatsApp sticker-audio extension field 26).
function encodeLengthDelimitedField(fieldNumber: number, payload: Uint8Array): Uint8Array {
   return Uint8Array.from([
      ...encodeVarint((fieldNumber << 3) | 2),
      ...encodeVarint(payload.length),
      ...payload
   ])
}

export const run: PluginDefinition = {
   usage: ['stcaudio'],
   hidden: ['saudio', 'sa'],
   category: 'converter',
   async: async (m, { client, isPrefix, command, setting: exif, Utils, limitter }) => {
      try {
         const q = m.quoted ?? m
         const mime = client.message.get(q)?.mimetype ?? ''
         const seconds = q.msg?.seconds ?? (q as { seconds?: number }).seconds ?? 0

         if (/audio/i.test(mime)) {
            if (seconds > MAX_SECONDS) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', `❌ Maximum audio duration is ${MAX_SECONDS} seconds.`),
                  m
               )
            }

            const audio = await q.download()
            if (!audio) return client.reply(m.chat, global.status.wrong, m)

            queue.set(m.sender, { audio })
            return client.reply(
               m.chat,
               Utils.texted(
                  'bold',
                  `✅ Audio saved. Now send a photo/video (max ${MAX_SECONDS} seconds) with the caption ${isPrefix}stcaudio, or reply to one with ${isPrefix}stcaudio (valid for 5 minutes).`
               ),
               m
            )
         }

         if (/image\/(jpe?g|png)|video/i.test(mime)) {
            const data = queue.get(m.sender)
            if (!data) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', `❌ Send an audio first with the caption ${isPrefix}stcaudio`),
                  m
               )
            }

            if (/video/i.test(mime) && seconds > MAX_SECONDS) {
               return client.reply(
                  m.chat,
                  Utils.texted('bold', `❌ Maximum video duration is ${MAX_SECONDS} seconds.`),
                  m
               )
            }

            queue.delete(m.sender)
            await client.sendReact(m.chat, '🕒', m.key)

            const media = await q.download()
            if (!media) return client.reply(m.chat, global.status.wrong, m)

            const ptt = await Converter.toPTT(data.audio)
            const aud = (await client.waUpload(ptt, { type: 'audio' })) as Proto.Message.AudioMessage.$Properties

            const options = {
               packname: exif.sk_pack,
               author: exif.sk_author
            }
            const hasExif = Boolean(options.packname || options.author)
            const isImage = /image/i.test(mime)

            const webp = hasExif
               ? isImage
                  ? await Converter.writeExifImg(media, options)
                  : await Converter.writeExifVid(media, options)
               : isImage
                  ? await Converter.imageToWebp(media)
                  : await Converter.videoToWebp(media)

            const stk = await client.waUpload(webp, { type: 'image' })
            const audioBytes = proto.Message.AudioMessage.encode({
               ...aud,
               mimetype: 'audio/ogg; codecs=opus',
               ptt: true
            }).finish()

            await client.message.send(
               m.chat,
               {
                  stickerMessage: {
                     ...stk,
                     $unknowns: [encodeLengthDelimitedField(26, audioBytes)]
                  }
               },
               {
                  quote: m,
                  additionalAttributes: { type: 'media' }
               }
            )

            limitter()
            return
         }

         await client.reply(
            m.chat,
            Utils.texted(
               'bold',
               `❌ Send or reply to an audio (max ${MAX_SECONDS} seconds) with the caption ${isPrefix + command} to get started.`
            ),
            m
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status.error, m)
      }
   },
   error: false,
   limit: true
}
