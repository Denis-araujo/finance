import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import {
  listGoals,
  listContributions,
  createGoal,
  addContribution,
  completeGoal,
} from './goals'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/creditCards.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/goals (integração)', () => {
  let userA: string
  let userB: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `goal-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `goal-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  // Mesmo achado da revisão que corrigiu lib/db/budgets.test.ts (:55): sem
  // isso, 'não devolve meta de outro usuário' só passa porque roda antes dos
  // testes que criam metas para userB, na ordem de declaração. Os testes de
  // userA seguem construindo estado uns sobre os outros de propósito (ex.:
  // "Sem prazo" criada aqui é reaproveitada em "marca a meta como
  // concluída"), então a limpeza fica restrita a userB.
  beforeEach(async () => {
    await prisma.goal.deleteMany({ where: { userId: userB } })
  })

  it('apaga os aportes junto com a meta', async () => {
    const goal = await prisma.goal.create({
      data: { userId: userA, nome: 'Descartável', valorAlvo: 100_000 },
    })
    await prisma.goalContribution.create({
      data: { goalId: goal.id, valor: 50_000, data: new Date('2026-07-01T00:00:00Z') },
    })

    await prisma.goal.delete({ where: { id: goal.id } })

    expect(await prisma.goalContribution.count({ where: { goalId: goal.id } })).toBe(0)
  })

  it('cria e devolve a meta traduzida para o domínio em inglês', async () => {
    await createGoal({
      userId: userA,
      name: 'Reserva de emergência',
      targetAmount: 6_000_000,
      deadline: new Date('2026-12-01T00:00:00Z'),
    })

    const goal = (await listGoals(userA)).find((g) => g.name === 'Reserva de emergência')

    expect(goal).toBeDefined()
    expect(goal!.targetAmount).toBe(6_000_000)
    expect(goal!.currentAmount).toBe(0)
    expect(goal!.deadline).toEqual(new Date('2026-12-01T00:00:00Z'))
    expect(goal!.completed).toBe(false)
  })

  it('aceita meta sem prazo', async () => {
    await createGoal({ userId: userA, name: 'Sem prazo', targetAmount: 100_000, deadline: null })

    const goal = (await listGoals(userA)).find((g) => g.name === 'Sem prazo')

    expect(goal!.deadline).toBeNull()
  })

  it('não devolve meta de outro usuário', async () => {
    expect(await listGoals(userB)).toEqual([])
  })

  it('registra o aporte e incrementa o acumulado na mesma transação', async () => {
    await createGoal({ userId: userA, name: 'Viagem', targetAmount: 1_200_000, deadline: null })
    const viagem = (await listGoals(userA)).find((g) => g.name === 'Viagem')!

    const ok = await addContribution({
      userId: userA,
      goalId: viagem.id,
      amount: 80_000,
      date: new Date('2026-07-05T00:00:00Z'),
    })

    expect(ok).toBe(true)

    const updated = (await listGoals(userA)).find((g) => g.id === viagem.id)!
    expect(updated.currentAmount).toBe(80_000)

    const contributions = await listContributions(userA, new Date('2026-01-01T00:00:00Z'))
    expect(contributions).toContainEqual({
      goalId: viagem.id,
      amount: 80_000,
      date: new Date('2026-07-05T00:00:00Z'),
    })
  })

  it('recusa aporte em meta de outro usuário e não move o acumulado', async () => {
    const alheia = await prisma.goal.create({
      data: { userId: userB, nome: 'Meta do outro', valorAlvo: 100_000 },
    })

    const ok = await addContribution({
      userId: userA,
      goalId: alheia.id,
      amount: 50_000,
      date: new Date('2026-07-05T00:00:00Z'),
    })

    expect(ok).toBe(false)

    const untouched = await prisma.goal.findUniqueOrThrow({ where: { id: alheia.id } })
    expect(untouched.valorAtual).toBe(0)
    expect(await prisma.goalContribution.count({ where: { goalId: alheia.id } })).toBe(0)
  })

  it('não devolve aportes de outro usuário', async () => {
    const outra = await prisma.goal.create({
      data: { userId: userB, nome: 'Meta B', valorAlvo: 100_000 },
    })
    await prisma.goalContribution.create({
      data: { goalId: outra.id, valor: 10_000, data: new Date('2026-07-01T00:00:00Z') },
    })

    const contributions = await listContributions(userA, new Date('2026-01-01T00:00:00Z'))

    expect(contributions.every((c) => c.goalId !== outra.id)).toBe(true)
  })

  it('não devolve aportes anteriores à janela pedida', async () => {
    const goal = (await listGoals(userA)).find((g) => g.name === 'Viagem')!
    await prisma.goalContribution.create({
      data: { goalId: goal.id, valor: 12_345, data: new Date('2025-01-10T00:00:00Z') },
    })

    const contributions = await listContributions(userA, new Date('2026-01-01T00:00:00Z'))

    expect(contributions.some((c) => c.amount === 12_345)).toBe(false)
  })

  it('marca a meta como concluída', async () => {
    const goal = (await listGoals(userA)).find((g) => g.name === 'Sem prazo')!

    expect(await completeGoal(userA, goal.id)).toBe(true)
    expect((await listGoals(userA)).find((g) => g.id === goal.id)!.completed).toBe(true)
  })

  it('recusa concluir meta de outro usuário', async () => {
    const alheia = await prisma.goal.create({
      data: { userId: userB, nome: 'Outra do outro', valorAlvo: 100_000 },
    })

    expect(await completeGoal(userA, alheia.id)).toBe(false)
    expect((await prisma.goal.findUniqueOrThrow({ where: { id: alheia.id } })).concluida).toBe(false)
  })
})
