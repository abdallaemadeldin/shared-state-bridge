export { createBridge } from './core/bridge'
export { getBridge, hasBridge, listBridges } from './core/registry'
export type {
  State,
  BridgeApi,
  BridgeConfig,
  BridgePlugin,
  SetState,
  Subscribe,
  Listener,
  SelectorListener,
  SubscribeOptions,
  PersistAdapter,
  PersistOptions,
  Selector,
  EqualityFn,
} from './core/types'
