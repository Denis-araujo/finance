import NextAuth from 'next-auth'
import { authConfig } from '@/lib/auth/config'

/**
 * Protege as rotas do app. A checagem de onboarding concluído acontece no
 * layout de `(app)`, não aqui — o middleware roda no edge, sem acesso ao
 * Prisma.
 *
 * Usa `authConfig` (a config compartilhada, sem adapter/Prisma/bcrypt) para
 * montar sua própria instância do Auth.js. Importar `auth` de `@/lib/auth`
 * diretamente traria o adapter Prisma (que usa o driver `pg`) e o bcrypt
 * para o bundle do edge runtime, que não suporta módulos Node.js — isso
 * quebra toda requisição com `Error: Failed to load external module
 * node:util/types`. Ler a sessão via JWT não precisa do adapter.
 */
const { auth } = NextAuth(authConfig)

export default auth((req) => {
  const logado = Boolean(req.auth)
  const { pathname } = req.nextUrl

  const rotaPublica = pathname === '/login' || pathname.startsWith('/api/auth')

  if (!logado && !rotaPublica) {
    return Response.redirect(new URL('/login', req.nextUrl))
  }
  if (logado && pathname === '/login') {
    return Response.redirect(new URL('/dashboard', req.nextUrl))
  }
})

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)'],
}
