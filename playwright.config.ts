import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 45000,
  use: {
    channel: process.env.BROWSER_CHANNEL ?? 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
  },
})
