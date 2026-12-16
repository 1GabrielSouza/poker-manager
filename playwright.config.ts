import { defineConfig, devices } from '@playwright/test'

import { FAKE_SUPABASE_URL } from './tests/e2e/fake-supabase/accounts'

const PORT = 4173
const baseURL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    // O fluxo multi-dispositivo roda só no desktop (abre os próprios "celulares").
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: /tournament-flow/ },
    {
      name: 'tablet',
      use: { ...devices['Desktop Chrome'], viewport: { width: 820, height: 1180 }, hasTouch: true },
      testIgnore: /tournament-flow/,
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      // Supabase falso: banco PGlite com as migrations reais (nunca o projeto real).
      command: 'npm run e2e:supabase',
      url: `${FAKE_SUPABASE_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npm run build:e2e && npm run preview -- --port ${String(PORT)} --strictPort`,
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
})
