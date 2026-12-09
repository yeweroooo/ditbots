const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function isPlainObject(value: unknown): value is Record<string, unknown> {
   return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function safeClone<T>(value: T): T {
   if (value === undefined || value === null) return value
   try {
      return structuredClone(value)
   } catch {
      return JSON.parse(JSON.stringify(value)) as T
   }
}

export class Init {
   getModel = <T>(object: T): T => {
      return safeClone(object)
   }

   execute = (
      targetObj: Record<string, unknown>,
      template: Record<string, unknown>,
      custom: Record<string, unknown> = {}
   ): void => {
      const merge = (target: Record<string, unknown>, source: Record<string, unknown>): void => {
         for (const key of Object.keys(source)) {
            if (FORBIDDEN_KEYS.has(key)) continue
            const val = source[key]

            if (!Object.hasOwn(target, key)) {
               target[key] = val !== null && typeof val === 'object' ? safeClone(val) : val
            } else if (isPlainObject(val) && isPlainObject(target[key])) {
               merge(target[key], val)
            }
         }
      }

      merge(targetObj, template)
      merge(targetObj, custom)
   }
}

export default new Init()
