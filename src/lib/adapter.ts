import { Proxy } from '@neoxr/zapo'
import type { SystemAdapter } from '../types/bot.js'

const url = process.env.DATABASE_URL

const strategies = [
   { regex: /mongo/i, proxy: Proxy.proxyMongo, name: 'Mongo' },
   { regex: /postgres/i, proxy: Proxy.proxyPgSql, name: 'PostgreSQL' },
   { regex: /mysql/i, proxy: Proxy.proxyMySql, name: 'MySQL' },
   { regex: /redis/i, proxy: Proxy.proxyRedis, name: 'Redis' }
] as const

const selected = strategies.find(({ regex }) => Boolean(url && regex.test(url)))
const selectedProxy = selected?.proxy || Proxy.proxySqlite

const adapter: SystemAdapter = {
   name: selected?.name || 'SQLite',
   proxy: selectedProxy,
   init: (models, structure, filename = 'database', botId = null) => {
      return selectedProxy.init(models, structure, filename, botId)
   }
}

export default adapter
