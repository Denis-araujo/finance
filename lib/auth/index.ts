import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import Google from 'next-auth/providers/google'
import { PrismaAdapter } from '@auth/prisma-adapter'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@/lib/db/client'
import { authConfig } from './config'

const credenciaisSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
})

/**
 * Instância completa do Auth.js, usada nas rotas de API e em Server
 * Components/Actions (runtime Node.js). Estende a config compartilhada
 * (`./config`) com o adapter Prisma e os providers.
 *
 * O `PrismaAdapter` assume que o modelo OAuth se chama `Account`. No nosso
 * domínio esse nome já significa conta bancária, então o modelo é
 * `AuthAccount` e os três métodos que tocam nele são sobrescritos abaixo.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: {
    ...PrismaAdapter(prisma),
    async linkAccount(account) {
      await prisma.authAccount.create({ data: account as never })
    },
    async unlinkAccount({ provider, providerAccountId }) {
      await prisma.authAccount.delete({
        where: { provider_providerAccountId: { provider, providerAccountId } },
      })
    },
    async getUserByAccount({ provider, providerAccountId }) {
      const encontrado = await prisma.authAccount.findUnique({
        where: { provider_providerAccountId: { provider, providerAccountId } },
        select: { user: true },
      })
      return encontrado?.user ?? null
    },
  },
  providers: [
    Google,
    Credentials({
      credentials: {
        email: { label: 'E-mail', type: 'email' },
        password: { label: 'Senha', type: 'password' },
      },
      async authorize(credentials) {
        const parsed = credenciaisSchema.safeParse(credentials)
        if (!parsed.success) return null

        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email },
        })
        // Usuário que se cadastrou via OAuth não tem passwordHash.
        if (!user?.passwordHash) return null

        const senhaConfere = await bcrypt.compare(
          parsed.data.password,
          user.passwordHash,
        )
        if (!senhaConfere) return null

        return { id: user.id, email: user.email, name: user.name }
      },
    }),
  ],
})
