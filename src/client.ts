import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client, Config, Utils } from '@neoxr/zapo'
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

   const client = new Client({
      plugsdir: path.resolve(__dirname, 'plugins'),
      presence: true,
      custom_id: 'ditbots',
      pairing: Config.pairing,
      engines: [store],
      debug: Boolean(Config.debuging)
   })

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

   const shutdown = (): void => {
      scheduler.stop()
      stopExtraListeners?.()
      stopExtraListeners = null
      void client.close?.()
      process.exit(0)
   }

   process.once('SIGINT', shutdown)
   process.once('SIGTERM', shutdown)
}

connect().catch((err) => {
   console.error('Failed to connect to WhatsApp. Please check your configuration and try again.', err)
   process.exit(1)
})
