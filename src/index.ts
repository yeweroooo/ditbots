import 'dotenv/config'
import { spawn, type ChildProcess } from 'node:child_process'
import fsExists from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import CFonts from 'cfonts'
import { Utils } from '@neoxr/zapo'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const SESSION_DIR = path.resolve('./sessions')
const TEMP_DIR = path.resolve('./temp')
const CONFIG_PATH = path.resolve('./config.json')

let childProcess: ChildProcess | null = null
let cleanInterval: NodeJS.Timeout | null = null
let shuttingDown = false

async function ensureDir(dir: string): Promise<void> {
   try {
      await fs.mkdir(dir, { recursive: true })
   } catch (error) {
      Utils.printError(`Failed to ensure directory ${dir}: ${String(error)}`)
   }
}

async function cleanTemp(): Promise<void> {
   try {
      const files = await fs.readdir(TEMP_DIR)
      await Promise.all(
         files.map(async (file) => {
            if (file.endsWith('.file')) return
            const filePath = path.join(TEMP_DIR, file)
            try {
               const stats = await fs.stat(filePath)
               if (stats.isFile()) await fs.unlink(filePath)
            } catch {
               Utils.printWarning(`Skip failed file: ${file}`)
            }
         })
      )
   } catch (error) {
      Utils.printError(`Error reading temp directory: ${String(error)}`)
   }
}

async function startAutoClean(): Promise<void> {
   await ensureDir(SESSION_DIR)
   await ensureDir(TEMP_DIR)
   await cleanTemp()
   cleanInterval = setInterval(() => {
      void cleanTemp()
   }, 60 * 60 * 1000)
   cleanInterval.unref()
}

function start(): void {
   if (shuttingDown) return

   const isTypeScriptEntry = __filename.endsWith('.ts')
   const entryFile = path.join(__dirname, isTypeScriptEntry ? 'client.ts' : 'client.js')
   const args = [...process.execArgv, entryFile, ...process.argv.slice(2)]

   childProcess = spawn(process.execPath, args, {
      stdio: ['inherit', 'inherit', 'inherit', 'ipc']
   })

   childProcess.on('message', (data) => {
      if (data === 'reset' && childProcess) {
         console.log('Restarting...')
         childProcess.kill()
         childProcess = null
      }
   })

   childProcess.on('exit', (code) => {
      childProcess = null
      if (shuttingDown) return
      console.error('Exited with code:', code)
      start()
   })
}

function handleSupervisorSignal(): void {
   shuttingDown = true
   if (cleanInterval) {
      clearInterval(cleanInterval)
      cleanInterval = null
   }
   if (childProcess) {
      childProcess.kill('SIGTERM')
      childProcess = null
   }
   process.exit(0)
}

function checkNodeVersion(): void {
   const [major = 0, minor = 0] = process.versions.node.split('.').map(Number)
   if (major < 20 || (major === 20 && minor < 9)) {
      console.error(
         `\n❌ This script requires Node.js >= 20.9.0.\n` +
            `   You are using Node.js ${process.versions.node}.\n`
      )
      process.exit(1)
   }
}

console.clear()
checkNodeVersion()

if (!fsExists.existsSync(CONFIG_PATH)) {
   console.error(
      '\n❌ Missing config.json in working directory.\n' +
         '   Run: cp config.example.json config.json and configure your owner/pairing settings.\n'
   )
   process.exit(1)
}

CFonts.say('DITBOTS', {
   font: 'tiny',
   align: 'center',
   colors: ['system']
})
CFonts.say('Github : https://github.com/yeweroooo/ditbots', {
   colors: ['system'],
   font: 'console',
   align: 'center'
})

process.once('SIGINT', handleSupervisorSignal)
process.once('SIGTERM', handleSupervisorSignal)

start()
void startAutoClean()
