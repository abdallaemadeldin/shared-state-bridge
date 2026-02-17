import type { State, BridgePlugin, BridgeApi } from '../core/types'
import type { SyncOptions } from './types'
import { SyncConnection } from './connection'
import { throttle } from '../core/utils'

/**
 * Generate a random client ID for echo prevention.
 */
function generateClientId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

/**
 * Create a sync plugin that synchronizes bridge state across apps
 * via WebSocket in real-time.
 *
 * @example
 * ```ts
 * import { createBridge } from 'shared-state-bridge'
 * import { sync } from 'shared-state-bridge/sync'
 *
 * const bridge = createBridge({
 *   name: 'app',
 *   initialState: { theme: 'light', count: 0 },
 *   plugins: [
 *     sync({
 *       url: 'wss://your-server.com/sync',
 *       channel: 'my-room',
 *       pick: ['theme'],
 *     }),
 *   ],
 * })
 * ```
 */
export function sync<T extends State>(options: SyncOptions<T>): BridgePlugin<T> {
  const {
    url,
    channel,
    pick,
    omit,
    throttleMs = 50,
    reconnect = true,
    maxReconnectAttempts = Infinity,
    reconnectInterval = 1000,
    maxReconnectInterval = 30000,
    onConnect,
    onDisconnect,
    onError,
    resolve,
  } = options

  const clientId = generateClientId()
  let connection: SyncConnection | null = null
  let bridge: BridgeApi<T> | null = null
  let sendState: ((state: T) => void) | null = null

  // Guard: when true, we are applying a remote state update.
  // onStateChange should NOT broadcast while this is true (echo prevention).
  let isApplyingRemote = false

  /**
   * Filter state keys based on pick/omit options.
   * Same pattern as the persist plugin.
   */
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
    name: 'sync',

    onInit: (bridgeApi: BridgeApi<T>) => {
      bridge = bridgeApi

      // Set up throttled send function
      sendState = throttle((state: T) => {
        if (!connection) return
        const filtered = filterState(state)
        connection.send({
          type: 'state',
          channel,
          clientId,
          state: filtered as Record<string, unknown>,
          timestamp: Date.now(),
        })
      }, throttleMs)

      // Create WebSocket connection
      connection = new SyncConnection({
        url,
        reconnect,
        maxReconnectAttempts,
        reconnectInterval,
        maxReconnectInterval,

        onConnect: () => {
          // Join the channel
          connection!.send({
            type: 'join',
            channel,
            clientId,
          })
          onConnect?.()
        },

        onDisconnect: () => {
          onDisconnect?.()
        },

        onError: (err) => {
          onError?.(err)
        },

        onMessage: (message) => {
          if (!bridge) return

          // Echo prevention: skip messages from ourselves
          if ('clientId' in message && message.clientId === clientId) return

          if (message.type === 'state' || message.type === 'full_state') {
            const remoteState = message.state as Partial<T>

            let stateToApply: Partial<T>

            if (resolve) {
              // Custom conflict resolution
              stateToApply = resolve(bridge.getState(), remoteState)
            } else {
              // Default: last-write-wins — just merge remote state
              stateToApply = remoteState
            }

            // Apply remote state with echo guard
            isApplyingRemote = true
            try {
              bridge.setState(stateToApply)
            } finally {
              isApplyingRemote = false
            }
          }
        },
      })

      connection.connect()
    },

    onStateChange: (state: T) => {
      // Don't broadcast if we're applying a remote update (echo prevention)
      if (isApplyingRemote) return
      sendState?.(state)
    },

    onDestroy: () => {
      connection?.destroy()
      connection = null
      bridge = null
      sendState = null
    },
  }
}
