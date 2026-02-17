/** State must be a plain object */
export type State = Record<string, unknown>

/** Full-state change listener */
export type Listener<T extends State> = (state: T, previousState: T) => void

/** Selector-based change listener */
export type SelectorListener<_T extends State, U> = (
  slice: U,
  previousSlice: U,
) => void

/** setState accepts partial updates or an updater function */
export interface SetState<T extends State> {
  (partial: Partial<T> | ((state: T) => Partial<T>)): void
  (state: T | ((state: T) => T), replace: true): void
}

/** Subscribe overloads: full-state or selector-based */
export interface Subscribe<T extends State> {
  (listener: Listener<T>): () => void
  <U>(
    selector: (state: T) => U,
    listener: SelectorListener<T, U>,
    options?: SubscribeOptions<U>,
  ): () => void
}

export interface SubscribeOptions<U> {
  equalityFn?: (a: U, b: U) => boolean
  fireImmediately?: boolean
}

/** Plugin lifecycle hooks */
export interface BridgePlugin<T extends State> {
  name: string
  onInit?: (bridge: BridgeApi<T>) => void
  onStateChange?: (state: T, previousState: T) => void
  onDestroy?: () => void
}

/** Configuration for createBridge */
export interface BridgeConfig<T extends State> {
  /** Unique name for global registry lookup */
  name: string
  /** Initial state value */
  initialState: T
  /** Optional plugins (e.g. persist) */
  plugins?: BridgePlugin<T>[]
}

/** The bridge instance API */
export interface BridgeApi<T extends State> {
  getState: () => T
  setState: SetState<T>
  subscribe: Subscribe<T>
  getInitialState: () => T
  destroy: () => void
  getName: () => string
}

/** Storage adapter interface for persistence */
export interface PersistAdapter {
  getItem: (key: string) => string | null | Promise<string | null>
  setItem: (key: string, value: string) => void | Promise<void>
  removeItem: (key: string) => void | Promise<void>
}

/** Persistence plugin options */
export interface PersistOptions<T extends State> {
  /** Storage adapter (localStorageAdapter, asyncStorageAdapter, etc.) */
  adapter: PersistAdapter
  /** Storage key */
  key: string
  /** Only persist these keys */
  pick?: (keyof T)[]
  /** Exclude these keys from persistence */
  omit?: (keyof T)[]
  /** Custom serializer (default: JSON.stringify) */
  serialize?: (state: unknown) => string
  /** Custom deserializer (default: JSON.parse) */
  deserialize?: (raw: string) => unknown
  /** Schema version for migrations */
  version?: number
  /** Migration function when version changes */
  migrate?: (persisted: unknown, version: number) => Partial<T>
  /** Throttle writes in ms (default: 100) */
  throttleMs?: number
}

/** Selector function type */
export type Selector<T extends State, U> = (state: T) => U

/** Equality function type */
export type EqualityFn<U> = (a: U, b: U) => boolean
