import os from 'node:os'
import type { PluginDefinition, ZapoUtilsExtended } from '../../types/bot.js'

interface MemoryStats {
   rss: string
   heapTotal: string
   heapUsed: string
   external: string
   arrayBuffers: string
}

function getMemoryStats(): MemoryStats {
   const formatMemory = (byteCount: number): string => `${(byteCount / 1024 / 1024).toFixed(2)} MB`
   const memoryData = process.memoryUsage()

   return {
      rss: formatMemory(memoryData.rss),
      heapTotal: formatMemory(memoryData.heapTotal),
      heapUsed: formatMemory(memoryData.heapUsed),
      external: formatMemory(memoryData.external),
      arrayBuffers: formatMemory(memoryData.arrayBuffers || 0)
   }
}

// Measure on-demand instead of keeping a background interval that leaks across hot reloads.
async function measureCpuUsage(sampleMs = 300): Promise<string> {
   const startStats = os.cpus().map((cpu) => cpu.times)

   await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, sampleMs)
      timer.unref()
   })

   const endStats = os.cpus().map((cpu) => cpu.times)
   let idleDiff = 0
   let totalDiff = 0

   for (let i = 0; i < startStats.length && i < endStats.length; i++) {
      const start = startStats[i]
      const end = endStats[i]
      const startTotal = start.user + start.nice + start.sys + start.idle + start.irq
      const endTotal = end.user + end.nice + end.sys + end.idle + end.irq

      idleDiff += end.idle - start.idle
      totalDiff += endTotal - startTotal
   }

   const percentage = totalDiff > 0 ? 100 - Math.floor((idleDiff / totalDiff) * 100) : 0
   return `${percentage}%`
}

async function fetchIpInfo(Utils: ZapoUtilsExtended): Promise<Record<string, unknown>> {
   try {
      const json = await Utils.fetchAsJSON<Record<string, unknown>>('http://ip-api.com/json', {
         timeout: 10_000
      })
      if (!json || typeof json !== 'object') return {}
      delete json.status
      delete json.query
      return json
   } catch {
      return {}
   }
}

export const run: PluginDefinition = {
   usage: ['server'],
   hidden: ['p'],
   category: 'miscs',
   async: async (m, { client, Utils }) => {
      try {
         const [json, cpuUsage, rssSize, totalRamSize] = await Promise.all([
            fetchIpInfo(Utils),
            measureCpuUsage(),
            Utils.formatSize(process.memoryUsage().rss),
            Utils.formatSize(os.totalmem())
         ])

         const memoryUsage = getMemoryStats()

         let caption = `┌  ◦  Directory : ${process.cwd()}\n`
         caption += `│  ◦  OS : ${os.type()} (${os.arch()} / ${os.release()})\n`
         caption += `│  ◦  Node : ${process.version}\n`
         caption += `│  ◦  Process : ${process.pid}\n`
         caption += `│  ◦  Core : ${os.cpus().length}\n`
         caption += `│  ◦  CPU Usage : ${cpuUsage}\n`
         caption += `│  ◦  RAM : ${rssSize} / ${totalRamSize}\n`
         caption += `│  ◦  Heap Total : ${memoryUsage.heapTotal}\n`
         caption += `│  ◦  Heap Used : ${memoryUsage.heapUsed}\n`
         caption += `│  ◦  External : ${memoryUsage.external}\n`
         caption += `│  ◦  Array Buffers : ${memoryUsage.arrayBuffers}\n`
         for (const [key, val] of Object.entries(json)) {
            if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
               caption += `│  ◦  ${Utils.ucword(key)} : ${val}\n`
            }
         }
         caption += `│  ◦  Platform : ${os.platform()}\n`
         caption += `│  ◦  Uptime : ${Utils.toTime(os.uptime() * 1000)}\n`
         caption += `└  ◦  Processor : ${os.cpus()[0]?.model || 'Unknown'}\n\n`

         await client.replyButton(
            m.chat,
            [
               {
                  name: 'inapp_signup',
                  buttonParamsJson: JSON.stringify({})
               }
            ],
            m,
            {
               title: 'Server Information 🖥',
               content: caption.trim(),
               type: 'interactive'
            }
         )
      } catch (e) {
         console.error(e)
         await client.reply(m.chat, global.status?.error || 'Error', m)
      }
   },
   error: false
}
