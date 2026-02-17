import type { State, BridgeApi } from './types'

/**
 * Unique symbol key for the global registry.
 *
 * Symbol.for() returns the SAME symbol across all modules, even if
 * shared-state-bridge is accidentally duplicated in node_modules.
 * This is the critical trick that makes cross-package sharing work
 * in monorepos.
 */
const REGISTRY_KEY = Symbol.for('shared-state-bridge.registry')

function getRegistry(): Map<string, BridgeApi<State>> {
  const g = globalThis as Record<symbol, Map<string, BridgeApi<State>>>
  if (!g[REGISTRY_KEY]) {
    g[REGISTRY_KEY] = new Map()
  }
  return g[REGISTRY_KEY]
}

/**
 * Register a bridge in the global registry.
 * Throws if a bridge with the same name already exists.
 * @internal Called by createBridge
 */
export function registerBridge<T extends State>(
  name: string,
  bridge: BridgeApi<T>,
): void {
  const registry = getRegistry()
  if (registry.has(name)) {
    throw new Error(
      `[shared-state-bridge] A bridge named "${name}" already exists. ` +
        `Use getBridge("${name}") to access it, or destroy the existing one first.`,
    )
  }
  registry.set(name, bridge as BridgeApi<State>)
}

/**
 * Remove a bridge from the global registry.
 * @internal Called by bridge.destroy()
 */
export function unregisterBridge(name: string): void {
  getRegistry().delete(name)
}

/**
 * Retrieve a bridge by name from the global registry.
 *
 * Use the generic parameter to assert the expected state shape:
 * ```ts
 * const auth = getBridge<AuthState>('auth')
 * ```
 *
 * @throws If no bridge with that name exists
 */
export function getBridge<T extends State = State>(name: string): BridgeApi<T> {
  const registry = getRegistry()
  const bridge = registry.get(name)
  if (!bridge) {
    throw new Error(
      `[shared-state-bridge] No bridge named "${name}" found. ` +
        `Make sure createBridge({ name: "${name}" }) is called before getBridge().`,
    )
  }
  return bridge as unknown as BridgeApi<T>
}

/** Check if a bridge exists without throwing */
export function hasBridge(name: string): boolean {
  return getRegistry().has(name)
}

/** List all registered bridge names (useful for debugging) */
export function listBridges(): string[] {
  return Array.from(getRegistry().keys())
}
