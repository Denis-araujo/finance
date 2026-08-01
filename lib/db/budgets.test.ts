import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { currentBudgetLimits, setBudgetLimit } from './budgets'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/creditCards.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

const MAIO = new Date('2026-05-01T00:00:00Z')
const JUNHO = new Date('2026-06-01T00:00:00Z')
const JULHO = new Date('2026-07-01T00:00:00Z')
const SETEMBRO = new Date('2026-09-01T00:00:00Z')

describe('lib/db/budgets (integração)', () => {
  let userA: string
  let userB: string
  let categoryA: string
  let categoryA2: string
  let categoryB: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `budget-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `budget-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const catA = await prisma.category.create({
      data: { userId: userA, nome: 'Alimentação', icone: '🍽️', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' },
    })
    categoryA = catA.id

    const catA2 = await prisma.category.create({
      data: { userId: userA, nome: 'Transporte', icone: '🚗', cor: 'oklch(58% 0.16 250)', tipo: 'DESPESA' },
    })
    categoryA2 = catA2.id

    const catB = await prisma.category.create({
      data: { userId: userB, nome: 'Alimentação', icone: '🍽️', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' },
    })
    categoryB = catB.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  // Cada teste grava o próprio estado; sem isso os casos ficam acoplados à
  // ordem de execução do describe (achado da revisão da Task 7).
  beforeEach(async () => {
    await prisma.budget.deleteMany({ where: { userId: { in: [userA, userB] } } })
  })

  it('devolve lista vazia quando não há limite nenhum', async () => {
    expect(await currentBudgetLimits(userA, JULHO)).toEqual([])
  })

  it('grava e devolve o limite do mês', async () => {
    expect(
      await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JULHO, monthlyAmount: 80_000 }),
    ).toBe(true)

    expect(await currentBudgetLimits(userA, JULHO)).toEqual([
      { categoryId: categoryA, monthlyAmount: 80_000, month: JULHO },
    ])
  })

  it('gravar duas vezes no mesmo mês atualiza a linha, sem violar o unique', async () => {
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JULHO, monthlyAmount: 80_000 })
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JULHO, monthlyAmount: 95_000 })

    const limits = await currentBudgetLimits(userA, JULHO)

    expect(limits).toHaveLength(1)
    expect(limits[0].monthlyAmount).toBe(95_000)
  })

  it('usa o limite do mês anterior quando o mês corrente não tem linha', async () => {
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JUNHO, monthlyAmount: 50_000 })

    const limits = await currentBudgetLimits(userA, JULHO)

    expect(limits).toEqual([{ categoryId: categoryA, monthlyAmount: 50_000, month: JUNHO }])
  })

  it('não grava linha nova ao usar o fallback', async () => {
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JUNHO, monthlyAmount: 50_000 })

    await currentBudgetLimits(userA, JULHO)

    expect(await prisma.budget.count({ where: { userId: userA, mesReferencia: JULHO } })).toBe(0)
  })

  it('ignora limites de meses futuros', async () => {
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JUNHO, monthlyAmount: 50_000 })
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: SETEMBRO, monthlyAmount: 999_999 })

    const limits = await currentBudgetLimits(userA, JULHO)

    expect(limits[0].monthlyAmount).toBe(50_000)
  })

  it('cada categoria usa o fallback da sua própria história', async () => {
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JUNHO, monthlyAmount: 50_000 })
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JULHO, monthlyAmount: 80_000 })
    await setBudgetLimit({ userId: userA, categoryId: categoryA2, month: MAIO, monthlyAmount: 30_000 })

    const limits = await currentBudgetLimits(userA, JULHO)

    expect(limits).toHaveLength(2)
    expect(limits).toEqual(
      expect.arrayContaining([
        { categoryId: categoryA, monthlyAmount: 80_000, month: JULHO },
        { categoryId: categoryA2, monthlyAmount: 30_000, month: MAIO },
      ]),
    )
  })

  it('recusa gravar limite em categoria de outro usuário', async () => {
    expect(
      await setBudgetLimit({ userId: userA, categoryId: categoryB, month: JULHO, monthlyAmount: 10_000 }),
    ).toBe(false)

    expect(await prisma.budget.count({ where: { categoryId: categoryB } })).toBe(0)
  })

  it('não devolve limite de outro usuário', async () => {
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JULHO, monthlyAmount: 80_000 })

    expect(await currentBudgetLimits(userB, JULHO)).toEqual([])
  })
})
