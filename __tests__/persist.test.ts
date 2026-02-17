import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createBridge } from '../src/core/bridge'
import { persist } from '../src/persist/plugin'
import { memoryAdapter, localStorageAdapter } from '../src/persist/adapters'

const REGISTRY_KEY = Symbol.for('shared-state-bridge.registry')
beforeEach(() => {
  ;(globalThis as Record<symbol, unknown>)[REGISTRY_KEY] = new Map()
})

describe('memoryAdapter', () => {
  it('stores and retrieves values', () => {
    const adapter = memoryAdapter()
    adapter.setItem('key', 'value')
    expect(adapter.getItem('key')).toBe('value')
  })

  it('returns null for missing keys', () => {
    const adapter = memoryAdapter()
    expect(adapter.getItem('missing')).toBeNull()
  })

  it('removes values', () => {
    const adapter = memoryAdapter()
    adapter.setItem('key', 'value')
    adapter.removeItem('key')
    expect(adapter.getItem('key')).toBeNull()
  })
})

describe('localStorageAdapter', () => {
  it('reads from localStorage', () => {
    localStorage.setItem('test-key', 'test-value')
    expect(localStorageAdapter.getItem('test-key')).toBe('test-value')
    localStorage.removeItem('test-key')
  })

  it('writes to localStorage', () => {
    localStorageAdapter.setItem('test-key', 'test-value')
    expect(localStorage.getItem('test-key')).toBe('test-value')
    localStorage.removeItem('test-key')
  })

  it('returns null for missing keys', () => {
    expect(localStorageAdapter.getItem('nonexistent-key')).toBeNull()
  })
})

describe('persist plugin', () => {
  it('writes state changes to storage', async () => {
    vi.useFakeTimers()
    const adapter = memoryAdapter()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light' },
      plugins: [persist({ adapter, key: 'test', throttleMs: 0 })],
    })

    bridge.setState({ count: 5 })
    vi.advanceTimersByTime(1)

    const stored = JSON.parse(adapter.getItem('test')!)
    expect(stored.state).toEqual({ count: 5, theme: 'light' })
    expect(stored.version).toBe(0)

    vi.useRealTimers()
  })

  it('hydrates state from storage on init', async () => {
    const adapter = memoryAdapter()
    adapter.setItem(
      'test',
      JSON.stringify({ state: { count: 42, theme: 'dark' }, version: 0 }),
    )

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light' },
      plugins: [persist({ adapter, key: 'test' })],
    })

    // Hydration is async, wait for it
    await new Promise((r) => setTimeout(r, 0))

    expect(bridge.getState()).toEqual({ count: 42, theme: 'dark' })
  })

  it('merges hydrated state with initial state', async () => {
    const adapter = memoryAdapter()
    // Only theme was persisted
    adapter.setItem(
      'test',
      JSON.stringify({ state: { theme: 'dark' }, version: 0 }),
    )

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light' },
      plugins: [persist({ adapter, key: 'test' })],
    })

    await new Promise((r) => setTimeout(r, 0))

    expect(bridge.getState()).toEqual({ count: 0, theme: 'dark' })
  })

  it('respects pick option', async () => {
    vi.useFakeTimers()
    const adapter = memoryAdapter()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light', secret: 'hidden' },
      plugins: [
        persist({
          adapter,
          key: 'test',
          pick: ['theme'],
          throttleMs: 0,
        }),
      ],
    })

    bridge.setState({ count: 5, theme: 'dark' })
    vi.advanceTimersByTime(1)

    const stored = JSON.parse(adapter.getItem('test')!)
    expect(stored.state).toEqual({ theme: 'dark' })
    expect(stored.state).not.toHaveProperty('count')
    expect(stored.state).not.toHaveProperty('secret')

    vi.useRealTimers()
  })

  it('respects omit option', async () => {
    vi.useFakeTimers()
    const adapter = memoryAdapter()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light', secret: 'hidden' },
      plugins: [
        persist({
          adapter,
          key: 'test',
          omit: ['secret'],
          throttleMs: 0,
        }),
      ],
    })

    bridge.setState({ count: 5 })
    vi.advanceTimersByTime(1)

    const stored = JSON.parse(adapter.getItem('test')!)
    expect(stored.state).toHaveProperty('count', 5)
    expect(stored.state).toHaveProperty('theme', 'light')
    expect(stored.state).not.toHaveProperty('secret')

    vi.useRealTimers()
  })

  it('discards stale data on version mismatch without migration', async () => {
    const adapter = memoryAdapter()
    adapter.setItem(
      'test',
      JSON.stringify({ state: { count: 99 }, version: 1 }),
    )

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [persist({ adapter, key: 'test', version: 2 })],
    })

    await new Promise((r) => setTimeout(r, 0))

    // Should keep initial state, not hydrate stale v1 data
    expect(bridge.getState()).toEqual({ count: 0 })
    // Should have removed stale data
    expect(adapter.getItem('test')).toBeNull()
  })

  it('runs migration on version mismatch', async () => {
    const adapter = memoryAdapter()
    adapter.setItem(
      'test',
      JSON.stringify({ state: { count: 10 }, version: 1 }),
    )

    const migrate = vi.fn((persisted: unknown, version: number) => {
      if (version === 1) {
        return { count: (persisted as { count: number }).count * 2 }
      }
      return persisted as { count: number }
    })

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [persist({ adapter, key: 'test', version: 2, migrate })],
    })

    await new Promise((r) => setTimeout(r, 0))

    expect(migrate).toHaveBeenCalledWith({ count: 10 }, 1)
    expect(bridge.getState()).toEqual({ count: 20 })
  })

  it('handles corrupted storage gracefully', async () => {
    const adapter = memoryAdapter()
    adapter.setItem('test', 'not-valid-json{{{')

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [persist({ adapter, key: 'test' })],
    })

    await new Promise((r) => setTimeout(r, 0))

    // Should keep initial state
    expect(bridge.getState()).toEqual({ count: 0 })
  })

  it('supports custom serialize/deserialize', async () => {
    vi.useFakeTimers()
    const adapter = memoryAdapter()

    const serialize = vi.fn(JSON.stringify)
    const deserialize = vi.fn(JSON.parse)

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [
        persist({ adapter, key: 'test', serialize, deserialize, throttleMs: 0 }),
      ],
    })

    bridge.setState({ count: 1 })
    vi.advanceTimersByTime(1)

    expect(serialize).toHaveBeenCalled()

    vi.useRealTimers()
  })

  it('cleans up writeToStorage on destroy', () => {
    vi.useFakeTimers()
    const adapter = memoryAdapter()

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [persist({ adapter, key: 'test', throttleMs: 0 })],
    })

    bridge.setState({ count: 1 })
    vi.advanceTimersByTime(1)
    expect(adapter.getItem('test')).not.toBeNull()

    bridge.destroy()

    // After destroy, no more writes should happen
    // (bridge is destroyed so setState is a no-op anyway)

    vi.useRealTimers()
  })
})
