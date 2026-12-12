import { defineConfig } from 'vitest/config'

// Tests unitaires de la logique pure (conversions, calculs IP, analyse de l'état serveur...).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['./vitest.setup.ts']
  }
})
