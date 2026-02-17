import type {
  State,
  BridgeConfig,
  BridgeApi,
  Listener,
  SelectorListener,
  SubscribeOptions,
} from './types'
import { isFunction } from './utils'
import { registerBridge, unregisterBridge } from './registry'

/**
 * Create a new Bridge store instance.
 *
 * The bridge is automatically registered in the global registry under
 * `config.name`, making it accessible from any package in a monorepo
 * via `getBridge(name)`.
 *
 * @example
 * ```ts
 * const bridge = createBridge({
 *   name: 'app',
 *   initialState: { count: 0, theme: 'light' },
 * })
 *
 * bridge.setState({ count: 1 })
 * bridge.subscribe(state => console.log(state))
 * ```
 */
export function createBridge<T extends State>(config: BridgeConfig<T>): BridgeApi<T> {
  const { name, initialState, plugins = [] } = config

  let state: T = initialState
  const frozenInitialState: T = initialState
  const listeners = new Set<Listener<T>>()
  let isDestroyed = false

  const getState = (): T => state

  const getInitialState = (): T => frozenInitialState

  const getName = (): string => name

  const setState: BridgeApi<T>['setState'] = (
    partial: Partial<T> | ((state: T) => Partial<T>) | T | ((state: T) => T),
    replace?: boolean,
  ): void => {
    if (isDestroyed) return

    const previousState = state
    const nextPartial = isFunction(partial) ? partial(state) : partial

    if (replace) {
      state = nextPartial as T
    } else {
      state = Object.assign({}, state, nextPartial)
    }

    if (!Object.is(state, previousState)) {
      listeners.forEach((listener) => listener(state, previousState))
      plugins.forEach((plugin) => plugin.onStateChange?.(state, previousState))
    }
  }

  const subscribe: BridgeApi<T>['subscribe'] = <U = T>(
    selectorOrListener:
      | Listener<T>
      | ((state: T) => U),
    listenerOrUndefined?: SelectorListener<T, U>,
    options?: SubscribeOptions<U>,
  ): (() => void) => {
    if (isDestroyed) return () => {}

    // Overload 1: subscribe(listener)
    if (typeof listenerOrUndefined === 'undefined') {
      const listener = selectorOrListener as Listener<T>
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }

    // Overload 2: subscribe(selector, listener, options?)
    const selector = selectorOrListener as (state: T) => U
    const selectorListener = listenerOrUndefined
    const equalityFn = options?.equalityFn ?? Object.is
    let previousSlice = selector(state)

    const internalListener: Listener<T> = (currentState) => {
      const nextSlice = selector(currentState)
      if (!equalityFn(previousSlice, nextSlice)) {
        const prevSlice = previousSlice
        previousSlice = nextSlice
        selectorListener(nextSlice, prevSlice)
      }
    }

    listeners.add(internalListener)

    if (options?.fireImmediately) {
      selectorListener(previousSlice, previousSlice)
    }

    return () => {
      listeners.delete(internalListener)
    }
  }

  const destroy = (): void => {
    if (isDestroyed) return
    unregisterBridge(name)
    plugins.forEach((plugin) => plugin.onDestroy?.())
    listeners.clear()
    isDestroyed = true
  }

  const api: BridgeApi<T> = {
    getState,
    setState,
    subscribe,
    getInitialState,
    destroy,
    getName,
  }

  registerBridge(name, api)
  plugins.forEach((plugin) => plugin.onInit?.(api))

  return api
}
