import type { CartableApi } from '../shared/types'
import type { ApiFenetreCapture } from '../shared/captures'

declare global {
  interface Window {
    /** API exposée par le preload (contextBridge). Seul pont entre le rendu et le système. Absente des fenêtres de capture. */
    cartable: CartableApi
    /** Fenêtres de capture du lecteur PDF (P1) SEULEMENT : API restreinte à leur image. */
    cartableCapture?: ApiFenetreCapture
  }
}

export {}
