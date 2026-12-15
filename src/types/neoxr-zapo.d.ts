declare module '@neoxr/zapo' {
   type BotConfig = import('./bot.js').BotConfig
   type ProxyAdapter = import('./bot.js').ProxyAdapter
   type StoreInstance = import('./bot.js').StoreInstance
   type ZapoMessage = import('./bot.js').ZapoMessage
   type ZapoSocket = import('./bot.js').ZapoSocket
   type ZapoUtilsExtended = import('./bot.js').ZapoUtilsExtended

   export const Version: string
   export const Config: BotConfig
   export const Utils: ZapoUtilsExtended

   export const Proxy: {
      proxyJson: ProxyAdapter
      proxySqlite: ProxyAdapter
      proxyMongo: ProxyAdapter
      proxyPgSql: ProxyAdapter
      proxyRedis: ProxyAdapter
      proxyMySql: ProxyAdapter
   }

   export const Converter: {
      downloadStream: (url: string) => Promise<Buffer>
      isVideoFile: (buffer: Buffer) => boolean
      ffmpeg: (buffer: Buffer, args?: string[], ext?: string, ext2?: string) => Promise<Buffer>
      toAudio: (buffer: Buffer, ext?: string) => Promise<Buffer>
      toPTT: (buffer: Buffer, ext?: string) => Promise<Buffer>
      toVideo: (buffer: Buffer, ext?: string) => Promise<Buffer>
      toMp3: (buffer: Buffer, ext?: string) => Promise<Buffer>
      imageToWebp: (buffer: Buffer) => Promise<Buffer>
      videoToWebp: (buffer: Buffer) => Promise<Buffer>
      writeExifImg: (buffer: Buffer, options: { packname?: string; author?: string }) => Promise<Buffer>
      writeExifWebp: (buffer: Buffer, options: { packname?: string; author?: string }) => Promise<Buffer>
      writeExifVid: (buffer: Buffer, options: { packname?: string; author?: string }) => Promise<Buffer>
   }

   export interface ClientOptions {
      plugsdir: string
      presence?: boolean
      online?: boolean
      custom_id?: string
      pairing?: BotConfig['pairing']
      create_session?: {
         type: 'mongo' | 'postgres' | 'local' | 'mysql' | 'sqlite' | 'redis'
         session: string
         config?: Record<string, unknown>
         number?: string | number
         owner?: string | number
      }
      engines?: StoreInstance[]
      debug?: boolean
   }

   export class Client {
      sock: ZapoSocket
      options: ClientOptions
      ev: {
         on(event: string, listener: (...args: unknown[]) => void | Promise<void>): void
         off(event: string, listener: (...args: unknown[]) => void | Promise<void>): void
      }
      constructor(options: ClientOptions, override?: Record<string, unknown>)
      on(event: string, listener: (ctx: Record<string, unknown>) => void | Promise<void>): this
      once(event: string, listener: (ctx: Record<string, unknown>) => void | Promise<void>): this
      close?: () => Promise<void> | void
   }

   export class Cooldown {
      constructor(cooldownSeconds: number)
      cleanup(): void
      destroy(): void
   }

   export interface SpamOptions {
      RESET_TIMER: number
      HOLD_TIMER: number
      HOLD_THRESHOLD: number
      PERMANENT_THRESHOLD: number
      NOTIFY_THRESHOLD: number
      BANNED_THRESHOLD: number
   }

   export interface SpamResult {
      state: string
      msg: string
   }

   export class Spam {
      constructor(options: SpamOptions)
      detection(
         client: ZapoSocket,
         m: ZapoMessage,
         options: Record<string, unknown>
      ): SpamResult | null
      destroy(): void
   }

   export interface NeoxrApiResponse<T = unknown> {
      status: boolean
      msg?: string
      data?: T
      [key: string]: unknown
   }

   export class NeoxrApi {
      constructor(endpoint: string, apiKey?: string)
      neoxr<T = Record<string, unknown>>(
         path: string,
         params?: Record<string, unknown>
      ): Promise<NeoxrApiResponse<T>>
   }

   export class Security {
      constructor(...args: unknown[])
   }

   export class Chiper {
      constructor(...args: unknown[])
   }

   export const Instance: Record<string, unknown>
}
