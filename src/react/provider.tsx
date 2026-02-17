import React from 'react'
import type { BridgeApi, State } from '../core/types'
import { BridgeContext } from './context'

export interface BridgeProviderProps<T extends State> {
  bridge: BridgeApi<T>
  children: React.ReactNode
}

/**
 * Provides a bridge instance to the React component tree.
 *
 * @example
 * ```tsx
 * const bridge = createBridge({ name: 'app', initialState: { count: 0 } })
 *
 * function App() {
 *   return (
 *     <BridgeProvider bridge={bridge}>
 *       <Counter />
 *     </BridgeProvider>
 *   )
 * }
 * ```
 */
export function BridgeProvider<T extends State>({
  bridge,
  children,
}: BridgeProviderProps<T>): React.JSX.Element {
  return (
    <BridgeContext.Provider value={bridge as BridgeApi<State>}>
      {children}
    </BridgeContext.Provider>
  )
}
