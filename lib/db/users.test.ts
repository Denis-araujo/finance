import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { userExists } from './users'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/budgets.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/users (integração)', () => {
  let userId: string

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { email: `users-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com` },
    })
    userId = user.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.$disconnect()
  })

  it('confirma um usuário existente', async () => {
    expect(await userExists(userId)).toBe(true)
  })

  it('nega um id que não existe', async () => {
    expect(await userExists('cmnaoexisteaaaaaaaaaaaaaa')).toBe(false)
  })

  // O caso que motivou a função: o JWT continua válido depois que o usuário
  // some do banco, então quem lê a sessão precisa poder checar isso.
  it('nega um usuário que existia e foi apagado', async () => {
    const efemero = await prisma.user.create({
      data: { email: `users-efemero-${Date.now()}@exemplo.com` },
    })
    expect(await userExists(efemero.id)).toBe(true)

    await prisma.user.delete({ where: { id: efemero.id } })
    expect(await userExists(efemero.id)).toBe(false)
  })
})
