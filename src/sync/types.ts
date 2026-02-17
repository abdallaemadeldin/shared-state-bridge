import type { State } from '../core/types'

/** Configuration for the sync plugin */
export interface SyncOptions<T extends State> {
  /** WebSocket server URL (e.g. 'wss://your-server.com/sync') */
  url: string
  /** Channel/room name — clients on the same channel sync state */
  channel: string
  /** Only sync these keys */
  pick?: (keyof T)[]
  /** Exclude these keys from sync */
  omit?: (keyof T)[]
  /** Throttle outbound messages in ms (default: 50) */
  throttleMs?: number
  /** Auto-reconnect on disconnect (default: true) */
  reconnect?: boolean
  /** Max reconnect attempts (default: Infinity) */
  maxReconnectAttempts?: number
  /** Base reconnect interval in ms, doubles each attempt (default: 1000) */
  reconnectInterval?: number
  /** Max reconnect interval cap in ms (default: 30000) */
  maxReconnectInterval?: number
  /** Called when WebSocket connects */
  onConnect?: () => void
  /** Called when WebSocket disconnects */
  onDisconnect?: () => void
  /** Called on WebSocket or protocol error */
  onError?: (error: unknown) => void
  /** Custom conflict resolver: receives local and remote state, returns merged */
  resolve?: (localState: T, remoteState: Partial<T>) => Partial<T>
}

// ---- Wire Protocol Messages ----

/** Client -> Server: join a channel */
export interface JoinMessage {
  type: 'join'
  channel: string
  clientId: string
}

/** Client -> Server: broadcast state change */
export interface StateMessage {
  type: 'state'
  channel: string
  clientId: string
  state: Record<string, unknown>
  timestamp: number
}

/** Server -> Client: full state snapshot (sent on join if server supports it) */
export interface FullStateMessage {
  type: 'full_state'
  channel: string
  state: Record<string, unknown>
  timestamp: number
}

/** All outbound message types */
export type OutboundMessage = JoinMessage | StateMessage

/** All inbound message types */
export type InboundMessage = StateMessage | FullStateMessage
