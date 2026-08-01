import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/creditCards.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('GoalContribution (integração)', () => {
  let userId: string

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { email: `goal-schema-${Date.now()}@exemplo.com` },
    })
    userId = user.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.$disconnect()
  })

  it('apaga os aportes junto com a meta', async () => {
    const goal = await prisma.goal.create({
      data: { userId, nome: 'Reserva', valorAlvo: 6_000_000 },
    })
    await prisma.goalContribution.create({
      data: { goalId: goal.id, valor: 50_000, data: new Date('2026-07-01T00:00:00Z') },
    })

    expect(await prisma.goalContribution.count({ where: { goalId: goal.id } })).toBe(1)

    await prisma.goal.delete({ where: { id: goal.id } })

    expect(await prisma.goalContribution.count({ where: { goalId: goal.id } })).toBe(0)
  })
})
