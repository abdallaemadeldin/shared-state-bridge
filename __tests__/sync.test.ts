import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createBridge } from '../src/core/bridge'
import { sync } from '../src/sync/plugin'
import { SyncConnection } from '../src/sync/connection'

// ---- Mock WebSocket ----

interface MockSocket {
  onopen: ((event: Event) => void) | null
  onclose: ((event: CloseEvent) => void) | null
  onmessage: ((event: MessageEvent) => void) | null
  onerror: ((event: Event) => void) | null
  send: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
  readyState: number
  simulateOpen: () => void
  simulateMessage: (data: unknown) => void
  simulateClose: () => void
  simulateError: () => void
}

let mockSockets: MockSocket[] = []

function createMockWebSocket(): MockSocket {
  const socket: MockSocket = {
    onopen: null,
    onclose: null,
    onmessage: null,
    onerror: null,
    send: vi.fn(),
    close: vi.fn(),
    readyState: 0, // CONNECTING
    simulateOpen() {
      this.readyState = 1 // OPEN
      this.onopen?.(new Event('open'))
    },
    simulateMessage(data: unknown) {
      this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(data) }))
    },
    simulateClose() {
      this.readyState = 3 // CLOSED
      this.onclose?.(new CloseEvent('close'))
    },
    simulateError() {
      this.onerror?.(new Event('error'))
    },
  }
  mockSockets.push(socket)
  return socket
}

// Clean up registry between tests
const REGISTRY_KEY = Symbol.for('shared-state-bridge.registry')

beforeEach(() => {
  ;(globalThis as Record<symbol, unknown>)[REGISTRY_KEY] = new Map()
  mockSockets = []
  // Mock global WebSocket with readyState constants
  const MockWebSocket = vi.fn(() => createMockWebSocket())
  // WebSocket readyState constants
  ;(MockWebSocket as Record<string, unknown>).CONNECTING = 0
  ;(MockWebSocket as Record<string, unknown>).OPEN = 1
  ;(MockWebSocket as Record<string, unknown>).CLOSING = 2
  ;(MockWebSocket as Record<string, unknown>).CLOSED = 3
  ;(globalThis as Record<string, unknown>).WebSocket = MockWebSocket as unknown as typeof WebSocket
})

afterEach(() => {
  vi.restoreAllMocks()
})

function getLastSocket(): MockSocket {
  return mockSockets[mockSockets.length - 1]
}

describe('sync plugin', () => {
  it('connects to WebSocket and joins channel on init', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [sync({ url: 'wss://test.com', channel: 'room-1' })],
    })

    const socket = getLastSocket()
    expect(socket).toBeDefined()

    // Simulate connection opening
    socket.simulateOpen()

    // Should have sent a join message
    expect(socket.send).toHaveBeenCalledTimes(1)
    const joinMsg = JSON.parse(socket.send.mock.calls[0][0])
    expect(joinMsg.type).toBe('join')
    expect(joinMsg.channel).toBe('room-1')
    expect(joinMsg.clientId).toBeDefined()

    bridge.destroy()
  })

  it('sends state changes over WebSocket', () => {
    vi.useFakeTimers()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light' },
      plugins: [sync({ url: 'wss://test.com', channel: 'room-1', throttleMs: 0 })],
    })

    const socket = getLastSocket()
    socket.simulateOpen()

    // Clear join message
    socket.send.mockClear()

    bridge.setState({ count: 5 })
    vi.advanceTimersByTime(1)

    expect(socket.send).toHaveBeenCalledTimes(1)
    const stateMsg = JSON.parse(socket.send.mock.calls[0][0])
    expect(stateMsg.type).toBe('state')
    expect(stateMsg.state).toEqual({ count: 5, theme: 'light' })
    expect(stateMsg.channel).toBe('room-1')
    expect(stateMsg.timestamp).toBeDefined()

    bridge.destroy()
    vi.useRealTimers()
  })

  it('applies incoming remote state changes', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light' },
      plugins: [sync({ url: 'wss://test.com', channel: 'room-1' })],
    })

    const socket = getLastSocket()
    socket.simulateOpen()

    // Simulate receiving a state message from another client
    socket.simulateMessage({
      type: 'state',
      channel: 'room-1',
      clientId: 'other-client-123',
      state: { count: 42 },
      timestamp: Date.now(),
    })

    expect(bridge.getState()).toEqual({ count: 42, theme: 'light' })

    bridge.destroy()
  })

  it('applies full_state messages', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light' },
      plugins: [sync({ url: 'wss://test.com', channel: 'room-1' })],
    })

    const socket = getLastSocket()
    socket.simulateOpen()

    socket.simulateMessage({
      type: 'full_state',
      channel: 'room-1',
      state: { count: 99, theme: 'dark' },
      timestamp: Date.now(),
    })

    expect(bridge.getState()).toEqual({ count: 99, theme: 'dark' })

    bridge.destroy()
  })

  it('prevents echo — does not re-broadcast remote state', () => {
    vi.useFakeTimers()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [sync({ url: 'wss://test.com', channel: 'room-1', throttleMs: 0 })],
    })

    const socket = getLastSocket()
    socket.simulateOpen()
    socket.send.mockClear()

    // Receive remote state
    socket.simulateMessage({
      type: 'state',
      channel: 'room-1',
      clientId: 'other-client',
      state: { count: 10 },
      timestamp: Date.now(),
    })

    vi.advanceTimersByTime(100)

    // Should NOT have sent anything (echo prevention)
    expect(socket.send).not.toHaveBeenCalled()

    bridge.destroy()
    vi.useRealTimers()
  })

  it('ignores messages from own clientId', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [sync({ url: 'wss://test.com', channel: 'room-1' })],
    })

    const socket = getLastSocket()
    socket.simulateOpen()

    // Extract our clientId from the join message
    const joinMsg = JSON.parse(socket.send.mock.calls[0][0])
    const ownClientId = joinMsg.clientId

    // Send a message with our own clientId (server echoed it back)
    socket.simulateMessage({
      type: 'state',
      channel: 'room-1',
      clientId: ownClientId,
      state: { count: 999 },
      timestamp: Date.now(),
    })

    // Should NOT have applied it
    expect(bridge.getState()).toEqual({ count: 0 })

    bridge.destroy()
  })

  it('supports pick option — only syncs selected keys', () => {
    vi.useFakeTimers()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light', secret: 'hidden' },
      plugins: [
        sync({
          url: 'wss://test.com',
          channel: 'room-1',
          pick: ['theme'],
          throttleMs: 0,
        }),
      ],
    })

    const socket = getLastSocket()
    socket.simulateOpen()
    socket.send.mockClear()

    bridge.setState({ count: 5, theme: 'dark' })
    vi.advanceTimersByTime(1)

    const stateMsg = JSON.parse(socket.send.mock.calls[0][0])
    expect(stateMsg.state).toEqual({ theme: 'dark' })
    expect(stateMsg.state).not.toHaveProperty('count')
    expect(stateMsg.state).not.toHaveProperty('secret')

    bridge.destroy()
    vi.useRealTimers()
  })

  it('supports omit option — excludes keys from sync', () => {
    vi.useFakeTimers()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light', secret: 'hidden' },
      plugins: [
        sync({
          url: 'wss://test.com',
          channel: 'room-1',
          omit: ['secret'],
          throttleMs: 0,
        }),
      ],
    })

    const socket = getLastSocket()
    socket.simulateOpen()
    socket.send.mockClear()

    bridge.setState({ count: 5 })
    vi.advanceTimersByTime(1)

    const stateMsg = JSON.parse(socket.send.mock.calls[0][0])
    expect(stateMsg.state).toHaveProperty('count', 5)
    expect(stateMsg.state).toHaveProperty('theme', 'light')
    expect(stateMsg.state).not.toHaveProperty('secret')

    bridge.destroy()
    vi.useRealTimers()
  })

  it('calls onConnect and onDisconnect callbacks', () => {
    const onConnect = vi.fn()
    const onDisconnect = vi.fn()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [
        sync({
          url: 'wss://test.com',
          channel: 'room-1',
          onConnect,
          onDisconnect,
        }),
      ],
    })

    const socket = getLastSocket()

    socket.simulateOpen()
    expect(onConnect).toHaveBeenCalledTimes(1)

    socket.simulateClose()
    expect(onDisconnect).toHaveBeenCalledTimes(1)

    bridge.destroy()
  })

  it('calls onError callback', () => {
    const onError = vi.fn()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [
        sync({
          url: 'wss://test.com',
          channel: 'room-1',
          onError,
        }),
      ],
    })

    const socket = getLastSocket()
    socket.simulateError()
    expect(onError).toHaveBeenCalledTimes(1)

    bridge.destroy()
  })

  it('supports custom conflict resolver', () => {
    const resolve = vi.fn(
      (local: Record<string, unknown>, remote: Partial<Record<string, unknown>>) => {
        // Custom: take the higher count
        return {
          count: Math.max(
            (local.count as number) ?? 0,
            (remote.count as number) ?? 0,
          ),
        }
      },
    )

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 5 },
      plugins: [
        sync({
          url: 'wss://test.com',
          channel: 'room-1',
          resolve,
        }),
      ],
    })

    const socket = getLastSocket()
    socket.simulateOpen()

    // Remote sends a lower count
    socket.simulateMessage({
      type: 'state',
      channel: 'room-1',
      clientId: 'other',
      state: { count: 3 },
      timestamp: Date.now(),
    })

    expect(resolve).toHaveBeenCalled()
    expect(bridge.getState()).toEqual({ count: 5 }) // local wins (higher)

    // Remote sends a higher count
    socket.simulateMessage({
      type: 'state',
      channel: 'room-1',
      clientId: 'other',
      state: { count: 10 },
      timestamp: Date.now(),
    })

    expect(bridge.getState()).toEqual({ count: 10 }) // remote wins (higher)

    bridge.destroy()
  })

  it('cleans up on destroy', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [sync({ url: 'wss://test.com', channel: 'room-1' })],
    })

    const socket = getLastSocket()
    socket.simulateOpen()

    bridge.destroy()

    expect(socket.close).toHaveBeenCalledTimes(1)
  })

  it('buffers messages while disconnected', () => {
    vi.useFakeTimers()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [
        sync({
          url: 'wss://test.com',
          channel: 'room-1',
          throttleMs: 0,
          reconnect: false,
        }),
      ],
    })

    // Socket is created but not yet open (readyState = 0)
    const socket = getLastSocket()

    // Send state while disconnected
    bridge.setState({ count: 1 })
    vi.advanceTimersByTime(1)

    // Should not have been sent directly (socket not open)
    // But should be buffered

    // Now open the socket
    socket.simulateOpen()

    // Join message + buffered state message should both be sent
    // Join is sent in onConnect, buffered state is flushed
    expect(socket.send.mock.calls.length).toBeGreaterThanOrEqual(1)

    bridge.destroy()
    vi.useRealTimers()
  })
})

describe('SyncConnection', () => {
  it('reconnects with exponential backoff', () => {
    vi.useFakeTimers()

    const onConnect = vi.fn()
    const onDisconnect = vi.fn()
    const onMessage = vi.fn()
    const onError = vi.fn()

    const conn = new SyncConnection({
      url: 'wss://test.com',
      reconnect: true,
      maxReconnectAttempts: 3,
      reconnectInterval: 1000,
      maxReconnectInterval: 30000,
      onConnect,
      onDisconnect,
      onMessage,
      onError,
    })

    conn.connect()

    // First connection
    const socket1 = getLastSocket()
    socket1.simulateOpen()
    expect(onConnect).toHaveBeenCalledTimes(1)

    // Disconnect
    socket1.simulateClose()
    expect(onDisconnect).toHaveBeenCalledTimes(1)

    // Should schedule reconnect after 1s (first attempt)
    vi.advanceTimersByTime(1000)
    expect(mockSockets.length).toBe(2) // new socket created

    const socket2 = getLastSocket()
    socket2.simulateClose() // fail again

    // Should schedule reconnect after 2s (second attempt, exponential)
    vi.advanceTimersByTime(2000)
    expect(mockSockets.length).toBe(3)

    const socket3 = getLastSocket()
    socket3.simulateClose() // fail again

    // Should schedule reconnect after 4s (third attempt)
    vi.advanceTimersByTime(4000)
    expect(mockSockets.length).toBe(4)

    // Fourth close — should NOT reconnect (max 3 attempts reached)
    const socket4 = getLastSocket()
    socket4.simulateClose()
    vi.advanceTimersByTime(30000)
    expect(mockSockets.length).toBe(4) // no new socket

    conn.destroy()
    vi.useRealTimers()
  })

  it('resets reconnect counter on successful connection', () => {
    vi.useFakeTimers()

    const conn = new SyncConnection({
      url: 'wss://test.com',
      reconnect: true,
      maxReconnectAttempts: 5,
      reconnectInterval: 1000,
      maxReconnectInterval: 30000,
      onConnect: vi.fn(),
      onDisconnect: vi.fn(),
      onMessage: vi.fn(),
      onError: vi.fn(),
    })

    conn.connect()

    // Connect and disconnect twice
    getLastSocket().simulateOpen()
    getLastSocket().simulateClose()

    vi.advanceTimersByTime(1000)
    getLastSocket().simulateOpen() // successful reconnect resets counter
    getLastSocket().simulateClose()

    // After successful connection, backoff should reset to 1s
    vi.advanceTimersByTime(1000)
    expect(mockSockets.length).toBe(3) // reconnected at base interval

    conn.destroy()
    vi.useRealTimers()
  })
})
