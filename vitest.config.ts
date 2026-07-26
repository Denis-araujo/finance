import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    exclude: ['**/node_modules/**', '**/e2e/**'],
    // lib/db/transactions.test.ts é de integração e usa o singleton do
    // lib/db/client, que lê process.env.DATABASE_URL. O vitest não carrega
    // o .env, e mesmo que carregasse apontaria pro banco de dev: fixar o
    // echo_test aqui garante que nenhum teste toque no banco local de
    // desenvolvimento, do mesmo jeito que playwright.config.ts faz.
    env: {
      DATABASE_URL: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
    },
  },
})
