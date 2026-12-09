declare module '@neoxr/helper' {
   export interface HelperUploadResult {
      status?: boolean
      data?: {
         url?: string
         [key: string]: unknown
      }
      [key: string]: unknown
   }

   export function upload(media: Buffer | string): Promise<HelperUploadResult>
   export function short(url: string): Promise<HelperUploadResult>
   export function catbox(media: Buffer | string): Promise<HelperUploadResult>
   export function imgbb(media: Buffer | string): Promise<HelperUploadResult>
   export function tmpfiles(media: Buffer | string): Promise<HelperUploadResult>
   export function uguu(media: Buffer | string): Promise<HelperUploadResult>
}

declare module '@neoxr/store' {
   type StoreInstance = import('./bot.js').StoreInstance
   const store: StoreInstance & { default?: StoreInstance }
   export default store
}

declare module 'cfonts' {
   export interface CFontsOptions {
      font?: string
      align?: 'left' | 'center' | 'right'
      colors?: string[]
      background?: string
      letterSpacing?: number
      lineHeight?: number
      space?: boolean
      maxLength?: string | number
   }

   const CFonts: {
      say: (text: string, options?: CFontsOptions) => void
   }
   export default CFonts
}

declare module 'colors' {
   interface ColorFn {
      (text: unknown): string
   }
   const colors: {
      red: ColorFn
      yellow: ColorFn
      green: ColorFn
      blue: ColorFn
      cyan: ColorFn
      gray: ColorFn
      bold: ColorFn
      [key: string]: ColorFn
   }
   export default colors
}

declare module 'pm2' {
   export interface Pm2Process {
      pm_id?: number
      name?: string
      pm2_env?: {
         namespace?: string
         [key: string]: unknown
      }
   }

   export function connect(cb: (err?: Error | null) => void): void
   export function disconnect(): void
   export function list(cb: (err: Error | null, list: Pm2Process[]) => void): void
   export function stop(id: number | string, cb: (err?: Error | null) => void): void
}

declare module 'translate-google-api' {
   export interface TranslateOptions {
      tld?: string
      to: string
      from?: string
   }
   export default function translate(
      text: string,
      options: TranslateOptions
   ): Promise<string[]>
}
