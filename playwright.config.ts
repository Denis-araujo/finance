import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // O Playwright substitui process.env inteiramente ao especificar `env`
    // (não faz merge) — por isso herdamos tudo e sobrescrevemos só o
    // banco, para não apagar variáveis como AUTH_SECRET ou PATH.
    env: {
      ...(process.env as Record<string, string>),
      DATABASE_URL: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
    },
  },
})
