import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createBridge } from '../src/core/bridge'
import type { BridgePlugin } from '../src/core/types'

// Clean up registry between tests
const REGISTRY_KEY = Symbol.for('shared-state-bridge.registry')
beforeEach(() => {
  ;(globalThis as Record<symbol, unknown>)[REGISTRY_KEY] = new Map()
})

describe('createBridge', () => {
  it('returns a valid BridgeApi', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    expect(bridge.getState).toBeDefined()
    expect(bridge.setState).toBeDefined()
    expect(bridge.subscribe).toBeDefined()
    expect(bridge.getInitialState).toBeDefined()
    expect(bridge.destroy).toBeDefined()
    expect(bridge.getName).toBeDefined()
  })

  it('getName returns the bridge name', () => {
    const bridge = createBridge({ name: 'my-bridge', initialState: {} })
    expect(bridge.getName()).toBe('my-bridge')
  })
})

describe('getState', () => {
  it('returns the initial state', () => {
    const initial = { count: 0, name: 'test' }
    const bridge = createBridge({ name: 'test', initialState: initial })
    expect(bridge.getState()).toEqual(initial)
  })
})

describe('getInitialState', () => {
  it('always returns the original initial state', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    bridge.setState({ count: 5 })
    expect(bridge.getInitialState()).toEqual({ count: 0 })
    expect(bridge.getState()).toEqual({ count: 5 })
  })
})

describe('setState', () => {
  it('merges partial state', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light' },
    })
    bridge.setState({ count: 1 })
    expect(bridge.getState()).toEqual({ count: 1, theme: 'light' })
  })

  it('accepts an updater function', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    bridge.setState((prev) => ({ count: prev.count + 1 }))
    expect(bridge.getState()).toEqual({ count: 1 })
  })

  it('replaces state entirely with replace flag', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light' } as Record<string, unknown>,
    })
    bridge.setState({ count: 99 } as Record<string, unknown>, true)
    expect(bridge.getState()).toEqual({ count: 99 })
    expect(bridge.getState()).not.toHaveProperty('theme')
  })

  it('creates a new state reference on each update', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    const state1 = bridge.getState()
    bridge.setState({ count: 1 })
    const state2 = bridge.getState()
    expect(state1).not.toBe(state2)
  })
})

describe('subscribe', () => {
  it('notifies listeners on state change', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    const listener = vi.fn()
    bridge.subscribe(listener)
    bridge.setState({ count: 1 })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith({ count: 1 }, { count: 0 })
  })

  it('does not notify when state is the same reference', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    const listener = vi.fn()
    bridge.subscribe(listener)

    // Replace with same reference doesn't trigger (Object.assign creates new ref though)
    // But setting same values still creates new ref due to Object.assign
    const state = bridge.getState()
    bridge.setState(state, true)
    // Object.is check: same ref, no notification
    expect(listener).not.toHaveBeenCalled()
  })

  it('returns an unsubscribe function', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    const listener = vi.fn()
    const unsub = bridge.subscribe(listener)

    bridge.setState({ count: 1 })
    expect(listener).toHaveBeenCalledTimes(1)

    unsub()
    bridge.setState({ count: 2 })
    expect(listener).toHaveBeenCalledTimes(1) // not called again
  })

  it('supports multiple listeners', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    const listener1 = vi.fn()
    const listener2 = vi.fn()
    bridge.subscribe(listener1)
    bridge.subscribe(listener2)

    bridge.setState({ count: 1 })
    expect(listener1).toHaveBeenCalledTimes(1)
    expect(listener2).toHaveBeenCalledTimes(1)
  })

  it('fires listeners in subscription order', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    const order: number[] = []
    bridge.subscribe(() => order.push(1))
    bridge.subscribe(() => order.push(2))
    bridge.subscribe(() => order.push(3))

    bridge.setState({ count: 1 })
    expect(order).toEqual([1, 2, 3])
  })
})

describe('subscribe with selector', () => {
  it('only fires when selected slice changes', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0, theme: 'light' },
    })
    const listener = vi.fn()

    bridge.subscribe((s) => s.theme, listener)

    bridge.setState({ count: 1 }) // theme unchanged
    expect(listener).not.toHaveBeenCalled()

    bridge.setState({ theme: 'dark' })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith('dark', 'light')
  })

  it('supports custom equality function', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { items: [1, 2, 3] as number[] },
    })
    const listener = vi.fn()

    // Custom equality: compare array length only
    bridge.subscribe(
      (s) => s.items,
      listener,
      { equalityFn: (a, b) => (a as number[]).length === (b as number[]).length },
    )

    bridge.setState({ items: [4, 5, 6] }) // same length
    expect(listener).not.toHaveBeenCalled()

    bridge.setState({ items: [1] }) // different length
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('supports fireImmediately option', () => {
    const bridge = createBridge({
      name: 'test',
      initialState: { count: 5 },
    })
    const listener = vi.fn()

    bridge.subscribe((s) => s.count, listener, { fireImmediately: true })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith(5, 5)
  })
})

describe('destroy', () => {
  it('clears all listeners', () => {
    const bridge = createBridge({ name: 'test', initialState: { count: 0 } })
    const listener = vi.fn()
    bridge.subscribe(listener)

    bridge.destroy()
    // Calling setState after destroy should be a no-op
    bridge.setState({ count: 1 })
    expect(listener).not.toHaveBeenCalled()
  })

  it('is idempotent', () => {
    const bridge = createBridge({ name: 'test', initialState: {} })
    bridge.destroy()
    bridge.destroy() // should not throw
  })
})

describe('plugins', () => {
  it('calls onInit with bridge API', () => {
    const onInit = vi.fn()
    const plugin: BridgePlugin<{ count: number }> = { name: 'test-plugin', onInit }

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [plugin],
    })

    expect(onInit).toHaveBeenCalledTimes(1)
    expect(onInit).toHaveBeenCalledWith(bridge)
  })

  it('calls onStateChange after state updates', () => {
    const onStateChange = vi.fn()
    const plugin: BridgePlugin<{ count: number }> = {
      name: 'test-plugin',
      onStateChange,
    }

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [plugin],
    })

    bridge.setState({ count: 1 })
    expect(onStateChange).toHaveBeenCalledWith({ count: 1 }, { count: 0 })
  })

  it('calls onDestroy when bridge is destroyed', () => {
    const onDestroy = vi.fn()
    const plugin: BridgePlugin<{ count: number }> = {
      name: 'test-plugin',
      onDestroy,
    }

    const bridge = createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [plugin],
    })

    bridge.destroy()
    expect(onDestroy).toHaveBeenCalledTimes(1)
  })

  it('supports multiple plugins', () => {
    const onInit1 = vi.fn()
    const onInit2 = vi.fn()

    createBridge({
      name: 'test',
      initialState: { count: 0 },
      plugins: [
        { name: 'plugin-1', onInit: onInit1 },
        { name: 'plugin-2', onInit: onInit2 },
      ],
    })

    expect(onInit1).toHaveBeenCalledTimes(1)
    expect(onInit2).toHaveBeenCalledTimes(1)
  })
})
