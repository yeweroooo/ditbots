import { short } from '@neoxr/helper'
import { fetchSiputzxFacebook, type SiputzxFacebookMedia } from '../../lib/siputzx.js'
import type { PluginContext, PluginDefinition, ZapoMessage, ZapoSocket } from '../../types/bot.js'

export interface FacebookPluginDeps {
   fetchMedia: (url: string) => Promise<SiputzxFacebookMedia | null>
   shortenUrl: (url: string) => Promise<string>
}

interface MediaCandidate {
   url: string
   quality: 'HD' | 'SD'
}

export function isFacebookUrl(rawUrl: string): boolean {
   try {
      const parsed = new URL(rawUrl.trim())
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
      if (parsed.username || parsed.password) return false
      return /(?:^|\.)(?:facebook\.com|fb\.watch|fb\.com)$/i.test(parsed.hostname)
   } catch {
      return false
   }
}

export async function defaultShortenUrl(
   url: string,
   shortFn: (input: string) => Promise<{ data?: { url?: string } }> = short
): Promise<string> {
   try {
      const shortRes = await shortFn(url)
      return shortRes?.data?.url || url
   } catch {
      return url
   }
}

export async function deliverFacebookMedia(
   url: string,
   m: ZapoMessage,
   { client, users, Config, Utils }: Pick<PluginContext, 'client' | 'users' | 'Config' | 'Utils'>,
   deps: Partial<FacebookPluginDeps> = {}
): Promise<boolean> {
   const fetchMedia = deps.fetchMedia ?? ((targetUrl: string) => fetchSiputzxFacebook(targetUrl))
   const shortenUrl = deps.shortenUrl ?? defaultShortenUrl

   const media = await fetchMedia(url)
   if (!media) {
      await client.reply(m.chat, global.status.fail, m)
      return false
   }

   const candidates: MediaCandidate[] = []
   if (media.hd) candidates.push({ url: media.hd, quality: 'HD' })
   if (media.sd && media.sd !== media.hd) candidates.push({ url: media.sd, quality: 'SD' })
   if (!candidates.length) {
      await client.reply(m.chat, global.status.fail, m)
      return false
   }

   const maxUploadMb = users.premium ? Config.max_upload : Config.max_upload_free
   let selected: (MediaCandidate & { size: string }) | null = null
   let oversized: (MediaCandidate & { size: string }) | null = null

   for (const candidate of candidates) {
      const size = await Utils.getSizeFromUrl(candidate.url)
      if (!Utils.sizeLimit(size, maxUploadMb).oversize) {
         selected = { ...candidate, size }
         break
      }
      oversized = { ...candidate, size }
   }

   if (!selected) {
      const oversizeSize = oversized?.size ?? '0 B'
      if (users.premium && oversized) {
         const shortUrl = await shortenUrl(oversized.url)
         await client.reply(
            m.chat,
            `💀 File size (${oversizeSize}) exceeds the maximum limit, download it by yourself via this link : ${shortUrl}`,
            m
         )
         return false
      }
      await client.reply(
         m.chat,
         `⚠️ File size (${oversizeSize}), you can only download files with a maximum size of ${Config.max_upload_free} MB and for premium users a maximum of ${Config.max_upload} MB.`,
         m
      )
      return false
   }

   const caption = [
      media.title,
      media.duration ? `◦ *Duration* : ${media.duration}` : '',
      `◦ *Quality* : ${selected.quality}`
   ]
      .filter(Boolean)
      .join('\n')

   await client.sendFile(m.chat, selected.url, Utils.filename('mp4'), caption, m, {
      document: Utils.sizeLimit(selected.size, 99).oversize
   })
   return true
}

export async function replyFacebookError(
   error: unknown,
   m: ZapoMessage,
   client: ZapoSocket
): Promise<unknown> {
   console.error(error)
   return client.reply(m.chat, global.status.error, m)
}

export function createFacebookPlugin(deps: Partial<FacebookPluginDeps> = {}): PluginDefinition {
   return {
      usage: ['fb'],
      hidden: ['fbdl', 'fbvid'],
      use: 'link',
      category: 'downloader',
      async: async (m, { client, args, isPrefix, command, users, Config, Utils, limitter }) => {
         try {
            const rawUrl = args[0]?.trim()
            if (!rawUrl) {
               return client.reply(m.chat, Utils.example(isPrefix, command, 'https://fb.watch/7B5KBCgdO3'), m)
            }
            if (!isFacebookUrl(rawUrl)) return client.reply(m.chat, global.status.invalid, m)

            await client.sendReact(m.chat, '🕒', m.key)
            if (await deliverFacebookMedia(rawUrl, m, { client, users, Config, Utils }, deps)) {
               limitter()
            }
         } catch (e) {
            await replyFacebookError(e, m, client)
         }
      },
      error: false,
      limit: true
   }
}

export const run: PluginDefinition = createFacebookPlugin()
