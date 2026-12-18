import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') }
      }
    }
  },
  preload: {
    build: {
      // Preloads en sandbox : ils ne peuvent charger AUCUN fichier relatif. Chaque entrée doit être un seul fichier,
      // sans morceau partagé (sinon écran noir, v0.4.0). Vérifié après chaque construction par scripts/verifier-preload.cjs.
      isolatedEntries: true,
      externalizeDeps: false,
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          // Fenêtres de capture (P1) : leur propre preload, qui n'expose QUE window.cartableCapture.
          capture: resolve(__dirname, 'src/preload/capture.ts')
        }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react()],
    server: {
      fs: { allow: [resolve(__dirname)] }
    },
    build: {
      minify: true,
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') }
      }
    }
  }
})
