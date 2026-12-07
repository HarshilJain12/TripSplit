import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
    // DB tests boot an in-process Postgres (PGlite); allow for slow first start.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
})
