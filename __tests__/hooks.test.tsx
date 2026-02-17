import { describe, it, expect, beforeEach } from 'vitest'
import React from 'react'
import { renderHook, act } from '@testing-library/react'
import { createBridge } from '../src/core/bridge'
import { BridgeProvider } from '../src/react/provider'
import { useBridge, useBridgeState } from '../src/react/hooks'
import type { BridgeApi } from '../src/core/types'

const REGISTRY_KEY = Symbol.for('shared-state-bridge.registry')
beforeEach(() => {
  ;(globalThis as Record<symbol, unknown>)[REGISTRY_KEY] = new Map()
})

interface TestState {
  count: number
  theme: string
  nested: { value: number }
}

function createTestBridge(name = 'test') {
  return createBridge<TestState>({
    name,
    initialState: { count: 0, theme: 'light', nested: { value: 42 } },
  })
}

function createWrapper(bridge: BridgeApi<TestState>) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <BridgeProvider bridge={bridge}>{children}</BridgeProvider>
  }
}

describe('useBridge', () => {
  it('returns the bridge from context', () => {
    const bridge = createTestBridge()
    const { result } = renderHook(() => useBridge<TestState>(), {
      wrapper: createWrapper(bridge),
    })
    expect(result.current).toBe(bridge)
  })

  it('throws when used outside BridgeProvider', () => {
    expect(() => {
      renderHook(() => useBridge())
    }).toThrow('useBridge() must be used within a <BridgeProvider>')
  })
})

describe('useBridgeState', () => {
  it('returns selected state from context', () => {
    const bridge = createTestBridge()
    const { result } = renderHook(
      () => useBridgeState<TestState, number>((s) => s.count),
      { wrapper: createWrapper(bridge) },
    )
    expect(result.current).toBe(0)
  })

  it('returns selected state with direct bridge', () => {
    const bridge = createTestBridge()
    const { result } = renderHook(() =>
      useBridgeState(bridge, (s) => s.theme),
    )
    expect(result.current).toBe('light')
  })

  it('returns full state when no selector given', () => {
    const bridge = createTestBridge()
    const { result } = renderHook(() => useBridgeState(bridge))
    expect(result.current).toEqual({
      count: 0,
      theme: 'light',
      nested: { value: 42 },
    })
  })

  it('re-renders when selected state changes', () => {
    const bridge = createTestBridge()
    const { result } = renderHook(() =>
      useBridgeState(bridge, (s) => s.count),
    )

    expect(result.current).toBe(0)

    act(() => {
      bridge.setState({ count: 5 })
    })

    expect(result.current).toBe(5)
  })

  it('does not re-render when unrelated state changes', () => {
    const bridge = createTestBridge()
    let renderCount = 0

    const { result } = renderHook(() => {
      renderCount++
      return useBridgeState(bridge, (s) => s.theme)
    })

    const initialRenderCount = renderCount
    expect(result.current).toBe('light')

    act(() => {
      bridge.setState({ count: 99 }) // theme unchanged
    })

    expect(result.current).toBe('light')
    expect(renderCount).toBe(initialRenderCount) // no extra render
  })

  it('supports shallow equality for object selectors', () => {
    const bridge = createTestBridge()
    let renderCount = 0

    const { result } = renderHook(() => {
      renderCount++
      return useBridgeState(
        bridge,
        (s) => ({ count: s.count, theme: s.theme }),
        { shallow: true },
      )
    })

    const initialRenderCount = renderCount
    expect(result.current).toEqual({ count: 0, theme: 'light' })

    // Update nested.value (unrelated to the selector output)
    act(() => {
      bridge.setState({ nested: { value: 100 } })
    })

    // Should NOT have re-rendered because count and theme haven't changed
    expect(renderCount).toBe(initialRenderCount)

    // Now update count (related to selector)
    act(() => {
      bridge.setState({ count: 1 })
    })

    expect(result.current).toEqual({ count: 1, theme: 'light' })
  })

  it('throws when selector used without context or bridge', () => {
    expect(() => {
      renderHook(() => useBridgeState((s: TestState) => s.count))
    }).toThrow('requires a <BridgeProvider>')
  })
})
