import type { OutboundMessage, InboundMessage } from './types'

export interface ConnectionOptions {
  url: string
  reconnect: boolean
  maxReconnectAttempts: number
  reconnectInterval: number
  maxReconnectInterval: number
  onMessage: (message: InboundMessage) => void
  onConnect: () => void
  onDisconnect: () => void
  onError: (error: unknown) => void
}

/**
 * WebSocket connection manager with auto-reconnect and message buffering.
 *
 * - Connects to the WebSocket server
 * - Buffers outbound messages while disconnected
 * - Flushes buffer on reconnect
 * - Exponential backoff reconnection (1s, 2s, 4s, 8s... capped)
 */
export class SyncConnection {
  private ws: WebSocket | null = null
  private options: ConnectionOptions
  private buffer: string[] = []
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private destroyed = false
  private _connected = false

  constructor(options: ConnectionOptions) {
    this.options = options
  }

  get connected(): boolean {
    return this._connected
  }

  connect(): void {
    if (this.destroyed) return
    this.createSocket()
  }

  send(message: OutboundMessage): void {
    const data = JSON.stringify(message)
    if (this._connected && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(data)
    } else {
      this.buffer.push(data)
    }
  }

  destroy(): void {
    this.destroyed = true
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws) {
      this.ws.onopen = null
      this.ws.onclose = null
      this.ws.onmessage = null
      this.ws.onerror = null
      this.ws.close()
      this.ws = null
    }
    this.buffer = []
    this._connected = false
  }

  private createSocket(): void {
    try {
      this.ws = new WebSocket(this.options.url)
    } catch (err) {
      this.options.onError(err)
      this.scheduleReconnect()
      return
    }

    this.ws.onopen = () => {
      this._connected = true
      this.reconnectAttempts = 0
      this.flushBuffer()
      this.options.onConnect()
    }

    this.ws.onclose = () => {
      const wasConnected = this._connected
      this._connected = false
      if (wasConnected) {
        this.options.onDisconnect()
      }
      this.scheduleReconnect()
    }

    this.ws.onerror = (event) => {
      this.options.onError(event)
    }

    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(
          typeof event.data === 'string' ? event.data : String(event.data),
        ) as InboundMessage
        this.options.onMessage(message)
      } catch {
        // Ignore malformed messages
      }
    }
  }

  private flushBuffer(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return
    const messages = this.buffer.splice(0)
    for (const data of messages) {
      this.ws.send(data)
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed) return
    if (!this.options.reconnect) return
    if (this.reconnectAttempts >= this.options.maxReconnectAttempts) return

    const delay = Math.min(
      this.options.reconnectInterval * Math.pow(2, this.reconnectAttempts),
      this.options.maxReconnectInterval,
    )
    this.reconnectAttempts++

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.destroyed) {
        this.createSocket()
      }
    }, delay)
  }
}
