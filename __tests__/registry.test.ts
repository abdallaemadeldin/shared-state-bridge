import { describe, it, expect, beforeEach } from 'vitest'
import { createBridge } from '../src/core/bridge'
import { getBridge, hasBridge, listBridges } from '../src/core/registry'

const REGISTRY_KEY = Symbol.for('shared-state-bridge.registry')
beforeEach(() => {
  ;(globalThis as Record<symbol, unknown>)[REGISTRY_KEY] = new Map()
})

describe('registry', () => {
  it('getBridge retrieves a created bridge', () => {
    const bridge = createBridge({ name: 'auth', initialState: { user: null } })
    const retrieved = getBridge('auth')
    expect(retrieved).toBe(bridge)
  })

  it('getBridge throws for unknown name', () => {
    expect(() => getBridge('nonexistent')).toThrow(
      'No bridge named "nonexistent" found',
    )
  })

  it('createBridge throws for duplicate name', () => {
    createBridge({ name: 'dup', initialState: {} })
    expect(() => createBridge({ name: 'dup', initialState: {} })).toThrow(
      'A bridge named "dup" already exists',
    )
  })

  it('hasBridge returns true for existing bridges', () => {
    createBridge({ name: 'exists', initialState: {} })
    expect(hasBridge('exists')).toBe(true)
    expect(hasBridge('nope')).toBe(false)
  })

  it('listBridges returns all bridge names', () => {
    createBridge({ name: 'a', initialState: {} })
    createBridge({ name: 'b', initialState: {} })
    createBridge({ name: 'c', initialState: {} })
    expect(listBridges()).toEqual(['a', 'b', 'c'])
  })

  it('destroy removes bridge from registry', () => {
    const bridge = createBridge({ name: 'temp', initialState: {} })
    expect(hasBridge('temp')).toBe(true)

    bridge.destroy()
    expect(hasBridge('temp')).toBe(false)
    expect(() => getBridge('temp')).toThrow()
  })

  it('allows re-creating a bridge after destroy', () => {
    const bridge1 = createBridge({ name: 'reuse', initialState: { v: 1 } })
    bridge1.destroy()

    const bridge2 = createBridge({ name: 'reuse', initialState: { v: 2 } })
    expect(bridge2.getState()).toEqual({ v: 2 })
    expect(getBridge('reuse')).toBe(bridge2)
  })

  it('getBridge returns correctly typed bridge', () => {
    interface AuthState { user: string | null; token: string | null }
    createBridge<AuthState>({
      name: 'typed',
      initialState: { user: null, token: null },
    })

    const bridge = getBridge<AuthState>('typed')
    const state = bridge.getState()
    // Type assertion: these should compile
    const _user: string | null = state.user
    const _token: string | null = state.token
    expect(_user).toBeNull()
    expect(_token).toBeNull()
  })

  it('shares registry across Symbol.for calls', () => {
    createBridge({ name: 'shared', initialState: { x: 1 } })

    // Simulate another module accessing the same registry
    const key = Symbol.for('shared-state-bridge.registry')
    const registry = (globalThis as Record<symbol, Map<string, unknown>>)[key]
    expect(registry.has('shared')).toBe(true)
  })
})
