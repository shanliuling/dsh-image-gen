/** Standalone test discovery independent of a containing DSH checkout. */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    setupFiles: ['tests/setup-dsh-home.ts'],
    environment: 'node',
  },
})
