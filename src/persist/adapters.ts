import type { PersistAdapter } from '../core/types'

/**
 * localStorage adapter for web environments.
 *
 * @example
 * ```ts
 * import { persist, localStorageAdapter } from 'shared-state-bridge/persist'
 *
 * const bridge = createBridge({
 *   name: 'app',
 *   initialState: { theme: 'light' },
 *   plugins: [persist({ adapter: localStorageAdapter, key: 'app-state' })],
 * })
 * ```
 */
export const localStorageAdapter: PersistAdapter = {
  getItem: (key: string) => {
    try {
      return globalThis.localStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem: (key: string, value: string) => {
    try {
      globalThis.localStorage.setItem(key, value)
    } catch {
      // Storage full or restricted (SSR, incognito)
    }
  },
  removeItem: (key: string) => {
    try {
      globalThis.localStorage.removeItem(key)
    } catch {
      // Restricted environment
    }
  },
}

/**
 * AsyncStorage adapter factory for React Native.
 *
 * Accepts the AsyncStorage instance as a parameter to avoid a hard
 * dependency on `@react-native-async-storage/async-storage`.
 *
 * @example
 * ```ts
 * import AsyncStorage from '@react-native-async-storage/async-storage'
 * import { persist, asyncStorageAdapter } from 'shared-state-bridge/persist'
 *
 * const bridge = createBridge({
 *   name: 'app',
 *   initialState: { theme: 'light' },
 *   plugins: [persist({ adapter: asyncStorageAdapter(AsyncStorage), key: 'app-state' })],
 * })
 * ```
 */
export function asyncStorageAdapter(asyncStorage: {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
  removeItem: (key: string) => Promise<void>
}): PersistAdapter {
  return {
    getItem: (key) => asyncStorage.getItem(key),
    setItem: (key, value) => asyncStorage.setItem(key, value),
    removeItem: (key) => asyncStorage.removeItem(key),
  }
}

/**
 * In-memory adapter for testing and SSR environments.
 *
 * @example
 * ```ts
 * import { persist, memoryAdapter } from 'shared-state-bridge/persist'
 *
 * const bridge = createBridge({
 *   name: 'test',
 *   initialState: { count: 0 },
 *   plugins: [persist({ adapter: memoryAdapter(), key: 'test-state' })],
 * })
 * ```
 */
export function memoryAdapter(): PersistAdapter {
  const store = new Map<string, string>()
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value)
    },
    removeItem: (key) => {
      store.delete(key)
    },
  }
}
