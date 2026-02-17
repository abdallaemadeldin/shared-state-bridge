/**
 * Shallow equality comparison for objects.
 * Returns true if both arguments have the same keys with Object.is-equal values.
 */
export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object') return false
  if (a === null || b === null) return false

  const keysA = Object.keys(a as object)
  const keysB = Object.keys(b as object)

  if (keysA.length !== keysB.length) return false

  for (const key of keysA) {
    if (
      !Object.prototype.hasOwnProperty.call(b, key) ||
      !Object.is(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
      )
    ) {
      return false
    }
  }

  return true
}

/** Type guard for functions */
export function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === 'function'
}

/**
 * Throttle function execution. Executes at most once per intervalMs.
 * Trailing calls are preserved (the last call during a throttle window
 * will fire after the interval).
 */
export function throttle<T extends (...args: never[]) => void>(
  fn: T,
  intervalMs: number,
): ((...args: Parameters<T>) => void) {
  let lastCall = 0
  let timeoutId: ReturnType<typeof setTimeout> | null = null
  let latestArgs: Parameters<T>

  return (...args: Parameters<T>) => {
    latestArgs = args
    const now = Date.now()
    const remaining = intervalMs - (now - lastCall)

    if (remaining <= 0) {
      if (timeoutId) {
        clearTimeout(timeoutId)
        timeoutId = null
      }
      lastCall = now
      fn(...latestArgs)
    } else if (!timeoutId) {
      timeoutId = setTimeout(() => {
        lastCall = Date.now()
        timeoutId = null
        fn(...latestArgs)
      }, remaining)
    }
  }
}
