import { defineConfig, devices } from '@playwright/test'

/**
 * Porta e diretório de build próprios do E2E, separados dos do `npm run dev`.
 *
 * Na mesma porta, o `reuseExistingServer` reaproveitava um dev server já
 * aberto — que lê o DATABASE_URL do .env e aponta para o banco de
 * desenvolvimento, não para o echo_test. O resultado era traiçoeiro: a app
 * gravava num banco e o runner consultava o outro, e os testes falhavam em
 * `findUniqueOrThrow` com "No record was found", como se o cadastro não
 * tivesse acontecido.
 *
 * A porta sozinha não resolve: o Next 16 recusa um segundo dev server no
 * mesmo projeto por causa de um lock em `<distDir>/lock`, que é por
 * diretório de build e não por porta. Daí o NEXT_DIST_DIR — ver
 * next.config.ts.
 */
const PORTA_E2E = 3100
const URL_E2E = `http://localhost:${PORTA_E2E}`
const DIST_DIR_E2E = '.next-e2e'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: URL_E2E,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORTA_E2E}`,
    url: URL_E2E,
    // Só reaproveita um servidor já na porta do E2E — que, por definição,
    // é um servidor que este mesmo config subiu, com o banco certo.
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // O Playwright substitui process.env inteiramente ao especificar `env`
    // (não faz merge) — por isso herdamos tudo e sobrescrevemos só o
    // banco, para não apagar variáveis como AUTH_SECRET ou PATH.
    env: {
      ...(process.env as Record<string, string>),
      DATABASE_URL: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
      NEXT_DIST_DIR: DIST_DIR_E2E,
    },
  },
})
