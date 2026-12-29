import { defineConfig } from '@playwright/test'

// The packaged runner owns the HTTPS boundary and switches volumes between phases.
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: {
    baseURL: 'https://127.0.0.1:8414',
    ignoreHTTPSErrors: true,
    viewport: { width: 360, height: 720 },
  },
})
