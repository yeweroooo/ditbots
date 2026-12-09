import chalk from 'chalk'
import colors from 'colors'
import { format } from 'date-fns'

const MAX_TRACKED_REJECTIONS = 200

const originalConsoleInfo = console.info
console.info = (...args: unknown[]): void => {
   const message = typeof args[0] === 'string' ? args[0] : ''
   if (
      message.includes('Closing session:') ||
      message.includes('Opening session:') ||
      message.includes('Removing old closed session:')
   ) {
      return
   }
   originalConsoleInfo(...args)
}

const originalConsoleError = console.error
console.error = (...args: unknown[]): void => {
   const firstArg = args[0] as { message?: unknown } | unknown
   const message = String(
      firstArg && typeof firstArg === 'object' && 'message' in firstArg
         ? firstArg.message
         : firstArg ?? ''
   )

   if (message.includes('query timeout') || message.includes('noise session')) {
      return
   }
   originalConsoleError(...args)
}

const originalConsoleWarn = console.warn
console.warn = (...args: unknown[]): void => {
   const firstArg = args[0] as { message?: unknown } | unknown
   const message = String(
      firstArg && typeof firstArg === 'object' && 'message' in firstArg
         ? firstArg.message
         : firstArg ?? ''
   )

   if (message.includes('Closing stale') || message.includes('Closing open session')) {
      return
   }
   originalConsoleWarn(...args)
}

const unhandledRejections = new Map<Promise<unknown>, unknown>()

process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
   const date = format(Date.now(), 'dd/MM/yy HH:mm:ss')
   if (err?.code === 'ENOMEM') {
      console.error(
         chalk.black(chalk.bgRed(' Exception ')),
         chalk.black(chalk.bgBlue(` ${date} `)),
         ':',
         colors.gray('Out of memory error detected. Cleaning up resources')
      )
   } else {
      console.error(
         chalk.black(chalk.bgRed(' Exception ')),
         chalk.black(chalk.bgBlue(` ${date} `)),
         ':',
         colors.gray(err)
      )
   }
   setTimeout(() => process.exit(1), 1000).unref()
})

process.on('unhandledRejection', (reason: unknown, promise: Promise<unknown>) => {
   if (unhandledRejections.size >= MAX_TRACKED_REJECTIONS) {
      const oldest = unhandledRejections.keys().next().value
      if (oldest) unhandledRejections.delete(oldest)
   }
   unhandledRejections.set(promise, reason)

   const message =
      reason && typeof reason === 'object' && 'message' in reason
         ? String((reason as { message?: unknown }).message ?? '')
         : ''
   if (message.includes('Timed')) return

   const date = format(Date.now(), 'dd/MM/yy HH:mm:ss')
   console.error(
      chalk.black(chalk.bgRed(' Rejection ')),
      chalk.black(chalk.bgBlue(` ${date} `)),
      ':',
      colors.gray(reason)
   )
   setTimeout(() => process.exit(1), 1000).unref()
})

process.on('rejectionHandled', (promise: Promise<unknown>) => {
   unhandledRejections.delete(promise)
})

process.on('warning', (warning: Error) => {
   if (warning?.name === 'MaxListenersExceededWarning') {
      console.warn(colors.yellow('Potential memory leak detected.'))
   }
})
