import { createContext } from 'react'
import type { BridgeApi, State } from '../core/types'

export const BridgeContext = createContext<BridgeApi<State> | null>(null)
