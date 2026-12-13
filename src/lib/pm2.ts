export default async function stopManagedPm2Processes(): Promise<void> {
   let pm2: typeof import('pm2')
   try {
      const pm2Module = await import('pm2')
      pm2 = (pm2Module as { default?: typeof import('pm2') }).default ?? pm2Module
   } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== 'ERR_MODULE_NOT_FOUND') {
         console.error(error)
      }
      return
   }

   await new Promise<void>((resolve) => {
      pm2.connect((connectError) => {
         if (connectError) {
            resolve()
            return
         }

         pm2.list((listError, list) => {
            if (listError) {
               pm2.disconnect()
               resolve()
               return
            }

            const targets = new Set(['gateway', 'bot', 'ditbots'])
            const targetProcesses = list.filter(
               (proc) =>
                  (proc.pm2_env?.namespace && targets.has(proc.pm2_env.namespace)) ||
                  (proc.name && targets.has(proc.name))
            )

            if (targetProcesses.length === 0) {
               pm2.disconnect()
               resolve()
               return
            }

            let stoppedCount = 0
            for (const proc of targetProcesses) {
               const procId = proc.pm_id ?? proc.name
               if (procId === undefined) {
                  stoppedCount++
                  if (stoppedCount === targetProcesses.length) {
                     pm2.disconnect()
                     resolve()
                  }
                  continue
               }

               pm2.stop(procId, (stopError) => {
                  if (stopError) {
                     console.error(
                        `[Error] Failed to stop process '${proc.name}' (ID: ${proc.pm_id}):`,
                        stopError
                     )
                  } else {
                     console.log(
                        `[Success] Process '${proc.name}' (ID: ${proc.pm_id}) has been stopped.`
                     )
                  }

                  stoppedCount++
                  if (stoppedCount === targetProcesses.length) {
                     pm2.disconnect()
                     resolve()
                  }
               })
            }
         })
      })
   })
}
