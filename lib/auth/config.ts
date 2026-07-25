import type { NextAuthConfig } from 'next-auth'

/**
 * Config compartilhada entre o middleware (edge runtime) e o servidor.
 *
 * Não inclui `adapter` nem os providers que dependem de módulos Node.js
 * (Prisma + driver `pg`, bcrypt) — o edge runtime do middleware não suporta
 * esses módulos. A config completa, usada nas rotas de API e em Server
 * Components/Actions, está em `lib/auth/index.ts`.
 */
export const authConfig: NextAuthConfig = {
  session: { strategy: 'jwt' },
  pages: { signIn: '/login' },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) token.id = user.id
      return token
    },
    session({ session, token }) {
      if (token.id) session.user.id = token.id as string
      return session
    },
  },
}
