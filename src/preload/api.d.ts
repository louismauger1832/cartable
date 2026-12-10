import type { CartableApi } from '../shared/types'

declare global {
  interface Window {
    /** API exposée par le preload (contextBridge). Seul pont entre le rendu et le système. */
    cartable: CartableApi
  }
}

export {}
