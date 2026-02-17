import type { State, BridgePlugin, BridgeApi, PersistOptions } from '../core/types'
import { throttle } from '../core/utils'

interface Envelope {
  state: unknown
  version: number
}

/**
 * Create a persistence plugin for a bridge.
 *
 * On init, hydrates state from storage. On state changes, writes
 * back to storage (throttled). Supports schema versioning and migrations.
 *
 * @example
 * ```ts
 * import { createBridge } from 'shared-state-bridge'
 * import { persist, localStorageAdapter } from 'shared-state-bridge/persist'
 *
 * const bridge = createBridge({
 *   name: 'app',
 *   initialState: { theme: 'light', count: 0 },
 *   plugins: [
 *     persist({
 *       adapter: localStorageAdapter,
 *       key: 'app-state',
 *       pick: ['theme'],        // only persist theme
 *       throttleMs: 200,        // debounce writes
 *     }),
 *   ],
 * })
 * ```
 */
export function persist<T extends State>(options: PersistOptions<T>): BridgePlugin<T> {
  const {
    adapter,
    key,
    pick,
    omit,
    serialize = JSON.stringify,
    deserialize = JSON.parse,
    version = 0,
    migrate,
    throttleMs = 100,
  } = options

  let writeToStorage: ((state: T) => void) | null = null

  function filterState(state: T): Partial<T> {
    if (pick) {
      const filtered: Partial<T> = {}
      for (const k of pick) {
        if (k in state) {
          filtered[k] = state[k]
        }
      }
      return filtered
    }
    if (omit) {
      const filtered = { ...state }
      for (const k of omit) {
        delete filtered[k]
      }
      return filtered
    }
    return state
  }

  return {
    name: 'persist',

    onInit: (bridge: BridgeApi<T>) => {
      // Set up throttled writer
      writeToStorage = throttle((state: T) => {
        const filtered = filterState(state)
        const envelope: Envelope = { state: filtered, version }
        adapter.setItem(key, serialize(envelope))
      }, throttleMs)

      // Hydrate from storage
      const hydrate = async () => {
        try {
          const raw = await adapter.getItem(key)
          if (raw === null) return

          const envelope = deserialize(raw) as Envelope
          let persisted = envelope.state as Partial<T>
          const persistedVersion = envelope.version ?? 0

          if (persistedVersion !== version) {
            if (migrate) {
              persisted = migrate(persisted, persistedVersion)
            } else {
              // Version mismatch without migration — discard stale data
              await adapter.removeItem(key)
              return
            }
          }

          bridge.setState(persisted as Partial<T>)
        } catch {
          // Hydration failed — continue with initial state
        }
      }

      hydrate()
    },

    onStateChange: (state: T) => {
      writeToStorage?.(state)
    },

    onDestroy: () => {
      writeToStorage = null
    },
  }
}
