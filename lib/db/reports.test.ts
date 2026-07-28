import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { findTransactionsInRange, findAccountBalances } from './reports'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/transactions.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/reports (integração)', () => {
  let userA: string
  let userB: string
  let accountA: string
  let categoryA: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `rep-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `rep-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const account = await prisma.account.create({
      data: {
        userId: userA,
        nome: 'Conta corrente',
        instituicao: 'Nubank',
        tipo: 'CORRENTE',
        moeda: 'BRL',
        saldoAtual: 150_000,
      },
    })
    accountA = account.id

    const category = await prisma.category.create({
      data: { userId: userA, nome: 'Alimentação', icone: '🍽️', cor: '#abc', tipo: 'DESPESA' },
    })
    categoryA = category.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('traz só transações dentro do intervalo', async () => {
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-08-10T00:00:00Z'),
        valor: 1_000,
        descricao: 'Dentro',
        tipo: 'DESPESA',
        accountId: accountA,
      },
    })
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-09-10T00:00:00Z'),
        valor: 2_000,
        descricao: 'Fora',
        tipo: 'DESPESA',
        accountId: accountA,
      },
    })

    const found = await findTransactionsInRange(
      userA,
      new Date('2026-08-01T00:00:00Z'),
      new Date('2026-08-31T23:59:59.999Z'),
    )

    const descriptions = found.map((t) => t.description)
    expect(descriptions).toContain('Dentro')
    expect(descriptions).not.toContain('Fora')
  })

  it('não traz transação PENDENTE_REVISAO', async () => {
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-10-05T00:00:00Z'),
        valor: 5_000,
        descricao: 'Aguardando revisão',
        tipo: 'DESPESA',
        status: 'PENDENTE_REVISAO',
        accountId: accountA,
      },
    })

    const found = await findTransactionsInRange(
      userA,
      new Date('2026-10-01T00:00:00Z'),
      new Date('2026-10-31T23:59:59.999Z'),
    )

    expect(found.map((t) => t.description)).not.toContain('Aguardando revisão')
  })

  it('não traz transação de outro usuário', async () => {
    const found = await findTransactionsInRange(
      userB,
      new Date('2026-08-01T00:00:00Z'),
      new Date('2026-08-31T23:59:59.999Z'),
    )
    expect(found).toEqual([])
  })

  it('traduz os campos do schema para o domínio em inglês', async () => {
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-11-04T00:00:00Z'),
        valor: 7_700,
        descricao: 'Padaria',
        tipo: 'DESPESA',
        accountId: accountA,
        categoryId: categoryA,
      },
    })

    const [transaction] = await findTransactionsInRange(
      userA,
      new Date('2026-11-01T00:00:00Z'),
      new Date('2026-11-30T23:59:59.999Z'),
    )

    expect(transaction.amount).toBe(7_700)
    expect(transaction.kind).toBe('DESPESA')
    expect(transaction.description).toBe('Padaria')
    expect(transaction.categoryName).toBe('Alimentação')
    expect(transaction.accountName).toBe('Conta corrente')
    expect(transaction.date).toEqual(new Date('2026-11-04T00:00:00Z'))
  })

  it('traduz os saldos das contas', async () => {
    const balances = await findAccountBalances(userA)

    expect(balances).toEqual([
      { name: 'Conta corrente', institution: 'Nubank', type: 'CORRENTE', balance: 150_000 },
    ])
  })

  it('não traz conta arquivada', async () => {
    const archived = await prisma.account.create({
      data: {
        userId: userA,
        nome: 'Conta velha',
        tipo: 'CORRENTE',
        moeda: 'BRL',
        saldoAtual: 999,
        arquivada: true,
      },
    })

    const balances = await findAccountBalances(userA)
    expect(balances.map((c) => c.name)).not.toContain('Conta velha')

    await prisma.account.delete({ where: { id: archived.id } })
  })

  it('não traz conta de outro usuário', async () => {
    expect(await findAccountBalances(userB)).toEqual([])
  })
})
