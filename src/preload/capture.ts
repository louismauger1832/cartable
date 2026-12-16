import { contextBridge } from 'electron'
import { apiFenetreCapture } from './captures'

/** Preload des fenêtres de capture (P1) : SEULE API exposée, window.cartableCapture. Jamais window.cartable. */
contextBridge.exposeInMainWorld('cartableCapture', apiFenetreCapture)
