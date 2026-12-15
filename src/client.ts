import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client, Config, Utils } from '@neoxr/zapo'
import { wamPlugin } from '@zapo-js/wam'
import stores from '@neoxr/store'
import colors from 'colors'
import system from './lib/adapter.js'
import './lib/config.js'
import './lib/functions.js'
import registerExtraListeners from './lib/listeners-extra.js'
import { models } from './lib/models.js'
import stopManagedPm2Processes from './lib/pm2.js'
import { BotScheduler } from './lib/scheduler.js'
import ZapoJS from './lib/zapo.js'
import './error.js'
import type { StoreInstance } from './types/bot.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const store = (stores.default || stores) as StoreInstance

store.config?.({
   max: Number(process.env.MAX_STORE || 100),
   debug: Boolean(Config.debuging)
})

const LOGOUT_ERROR_PATTERN =
   /Device logged out|Multi device mismatch|Method not allowed|Bad session file|Session opened on another server|403|516/i

async function connect(): Promise<void> {
   await system.proxy.init(models, models.structure, Config.database)

   const client = new Client(
      {
         plugsdir: path.resolve(__dirname, 'plugins'),
         presence: true,
         online: false,
         custom_id: 'ditbots',
         pairing: Config.pairing,
         create_session: { type: 'sqlite', session: 'ditbots' },
         engines: [store],
         debug: Boolean(Config.debuging)
      },
      {
         plugins: [wamPlugin()],
         deviceBrowser: 'Chrome',
         deviceOsDisplayName: 'Mac OS',
         deviceOsVersion: '14.6',
         recoverFromClientTooOld: true,
         markOnlineOnConnect: false
      }
   )

   const scheduler = new BotScheduler({
      config: Config,
      system,
      getSocket: () => client.sock ?? null
   })

   let stopExtraListeners: (() => void) | null = null

   client.on('error', async (errorCtx) => {
      const message = String((errorCtx as { message?: unknown })?.message ?? '')
      if (LOGOUT_ERROR_PATTERN.test(message)) {
         await stopManagedPm2Processes().catch((err) => Utils.printError(err))
      }
      console.error(colors.red(message))
   })

   client.once('ready', async () => {
      ZapoJS.bind(client.sock)
      scheduler.start()
   })

   stopExtraListeners = registerExtraListeners(system, client)

   const onConnection = (event: unknown): void => {
      const payload = (event ?? {}) as { status?: string; reason?: unknown; code?: unknown; isLogout?: unknown }
      if (payload.status !== 'close') return
      console.warn(
         colors.yellow(
            `[CONNECTION CLOSE] reason=${String(payload.reason ?? 'unknown')} code=${String(payload.code ?? 'null')} isLogout=${Boolean(payload.isLogout)}`
         )
      )
   }

   const onStreamFailure = (event: unknown): void => {
      const payload = (event ?? {}) as { reason?: unknown; failureCode?: unknown }
      console.warn(
         colors.yellow(
            `[STREAM FAILURE] reason=${String(payload.reason ?? 'unknown')} failureCode=${String(payload.failureCode ?? 'null')}`
         )
      )
   }

   client.ev.on('connection', onConnection)
   client.ev.on('stream_failure', onStreamFailure)

   let shuttingDown = false
   const shutdown = async (): Promise<void> => {
      if (shuttingDown) return
      shuttingDown = true
      scheduler.stop()
      stopExtraListeners?.()
      stopExtraListeners = null
      client.ev.off('connection', onConnection)
      client.ev.off('stream_failure', onStreamFailure)
      await Promise.race([
         Promise.resolve(client.close?.()).catch(() => {}),
         new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 5000)
            timer.unref?.()
         })
      ])
      process.exit(0)
   }

   process.once('SIGINT', () => {
      void shutdown()
   })
   process.once('SIGTERM', () => {
      void shutdown()
   })
}

connect().catch((err) => {
   console.error('Failed to connect to WhatsApp. Please check your configuration and try again.', err)
   process.exit(1)
})
