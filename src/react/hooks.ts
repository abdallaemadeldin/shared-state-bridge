import { useContext, useCallback, useRef } from 'react'
import { useSyncExternalStore } from 'react'
import type { BridgeApi, State } from '../core/types'
import { BridgeContext } from './context'
import { shallowEqual } from '../core/utils'

/**
 * Get the bridge instance from the nearest BridgeProvider.
 *
 * @throws If used outside a BridgeProvider
 *
 * @example
 * ```tsx
 * function Counter() {
 *   const bridge = useBridge<AppState>()
 *   return <button onClick={() => bridge.setState(s => ({ count: s.count + 1 }))}>+</button>
 * }
 * ```
 */
export function useBridge<T extends State = State>(): BridgeApi<T> {
  const bridge = useContext(BridgeContext)
  if (!bridge) {
    throw new Error(
      '[shared-state-bridge] useBridge() must be used within a <BridgeProvider>. ' +
        'Alternatively, pass the bridge directly to useBridgeState(bridge, selector).',
    )
  }
  return bridge as unknown as BridgeApi<T>
}

interface UseBridgeStateOptions {
  shallow?: boolean
}

/**
 * Subscribe to bridge state with selector support and automatic re-render optimization.
 *
 * Supports three call signatures:
 * - `useBridgeState(selector)` — uses bridge from BridgeProvider context
 * - `useBridgeState(bridge, selector)` — direct bridge reference
 * - `useBridgeState(bridge, selector, { shallow: true })` — shallow equality for object selectors
 *
 * @example
 * ```tsx
 * // From context
 * const count = useBridgeState(s => s.count)
 *
 * // Direct bridge reference
 * const theme = useBridgeState(bridge, s => s.theme)
 *
 * // Shallow equality for object selectors (prevents unnecessary re-renders)
 * const { name, email } = useBridgeState(
 *   bridge,
 *   s => ({ name: s.name, email: s.email }),
 *   { shallow: true }
 * )
 * ```
 */
export function useBridgeState<T extends State, U>(
  bridge: BridgeApi<T>,
  selector: (state: T) => U,
  options?: UseBridgeStateOptions,
): U
export function useBridgeState<T extends State, U>(
  selector: (state: T) => U,
  options?: UseBridgeStateOptions,
): U
export function useBridgeState<T extends State>(
  bridge: BridgeApi<T>,
): T
export function useBridgeState<T extends State, U = T>(
  bridgeOrSelector: BridgeApi<T> | ((state: T) => U),
  selectorOrOptions?: ((state: T) => U) | UseBridgeStateOptions,
  maybeOptions?: UseBridgeStateOptions,
): U {
  const contextBridge = useContext(BridgeContext)

  let bridge: BridgeApi<T>
  let selector: (state: T) => U
  let options: UseBridgeStateOptions = {}

  if (typeof bridgeOrSelector === 'function') {
    // useBridgeState(selector) or useBridgeState(selector, options)
    if (!contextBridge) {
      throw new Error(
        '[shared-state-bridge] useBridgeState(selector) requires a <BridgeProvider>. ' +
          'Or pass the bridge directly: useBridgeState(bridge, selector).',
      )
    }
    bridge = contextBridge as unknown as BridgeApi<T>
    selector = bridgeOrSelector as (state: T) => U
    options = (selectorOrOptions as UseBridgeStateOptions) ?? {}
  } else {
    // useBridgeState(bridge), useBridgeState(bridge, selector), useBridgeState(bridge, selector, options)
    bridge = bridgeOrSelector
    if (typeof selectorOrOptions === 'function') {
      selector = selectorOrOptions
      options = maybeOptions ?? {}
    } else {
      selector = ((s: T) => s) as unknown as (state: T) => U
      options = selectorOrOptions ?? {}
    }
  }

  const selectorRef = useRef(selector)
  selectorRef.current = selector

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      return bridge.subscribe(onStoreChange as unknown as (state: T, prev: T) => void)
    },
    [bridge],
  )

  const getSnapshot = useCallback(
    () => selectorRef.current(bridge.getState()),
    [bridge],
  )

  const getServerSnapshot = useCallback(
    () => selectorRef.current(bridge.getInitialState()),
    [bridge],
  )

  if (options.shallow) {
    return useSyncExternalStoreWithShallow(
      subscribe,
      getSnapshot,
      getServerSnapshot,
    )
  }

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

/**
 * Wraps useSyncExternalStore with shallow equality comparison.
 *
 * When a selector returns a new object reference every render
 * (e.g. `s => ({ a: s.a, b: s.b })`), Object.is would always
 * return false, causing unnecessary re-renders.
 *
 * This wrapper caches the previous snapshot and returns the cached
 * reference when the new value is shallowly equal, so Object.is
 * sees the same reference and skips the re-render.
 */
function useSyncExternalStoreWithShallow<U>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => U,
  getServerSnapshot: () => U,
): U {
  const prevRef = useRef<{ value: U; initialized: boolean }>({
    value: undefined as U,
    initialized: false,
  })

  const getSnapshotWithShallow = useCallback(() => {
    const next = getSnapshot()
    if (!prevRef.current.initialized) {
      prevRef.current = { value: next, initialized: true }
      return next
    }
    if (shallowEqual(prevRef.current.value, next)) {
      return prevRef.current.value
    }
    prevRef.current = { value: next, initialized: true }
    return next
  }, [getSnapshot])

  const getServerSnapshotWithShallow = useCallback(() => {
    const next = getServerSnapshot()
    prevRef.current = { value: next, initialized: true }
    return next
  }, [getServerSnapshot])

  return useSyncExternalStore(
    subscribe,
    getSnapshotWithShallow,
    getServerSnapshotWithShallow,
  )
}
