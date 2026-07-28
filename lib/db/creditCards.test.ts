import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { listCreditCards, createCreditCard } from './creditCards'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/reports.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/creditCards (integração)', () => {
  let userA: string
  let userB: string
  let accountA: string
  let accountB: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `card-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `card-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const accountARecord = await prisma.account.create({
      data: { userId: userA, nome: 'Conta corrente', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 0 },
    })
    accountA = accountARecord.id

    const accountBRecord = await prisma.account.create({
      data: { userId: userB, nome: 'Conta do outro', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 0 },
    })
    accountB = accountBRecord.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('cria e devolve o cartão traduzido para o domínio em inglês', async () => {
    const created = await createCreditCard({
      userId: userA,
      accountId: accountA,
      name: 'Cartão Nubank',
      brand: 'Mastercard',
      limit: 500_000,
      closingDay: 20,
      dueDay: 27,
    })
    expect(created).toBe(true)

    const cards = await listCreditCards(userA)
    const card = cards.find((c) => c.name === 'Cartão Nubank')

    expect(card).toBeDefined()
    expect(card!.brand).toBe('Mastercard')
    expect(card!.limit).toBe(500_000)
    expect(card!.closingDay).toBe(20)
    expect(card!.dueDay).toBe(27)
    expect(card!.accountName).toBe('Conta corrente')
  })

  it('recusa criar cartão numa conta de outro usuário', async () => {
    const created = await createCreditCard({
      userId: userA,
      accountId: accountB,
      name: 'Cartão alheio',
      brand: null,
      limit: 100_000,
      closingDay: 10,
      dueDay: 20,
    })

    expect(created).toBe(false)
    expect((await listCreditCards(userA)).map((c) => c.name)).not.toContain('Cartão alheio')
  })

  it('não devolve cartão de outro usuário', async () => {
    expect(await listCreditCards(userB)).toEqual([])
  })

  it('não devolve cartão arquivado', async () => {
    const archived = await prisma.creditCard.create({
      data: {
        userId: userA,
        accountId: accountA,
        nome: 'Cartão velho',
        limite: 1_000,
        diaFechamento: 5,
        diaVencimento: 15,
        arquivado: true,
      },
    })

    expect((await listCreditCards(userA)).map((c) => c.name)).not.toContain('Cartão velho')

    await prisma.creditCard.delete({ where: { id: archived.id } })
  })

  it('aceita cartão sem bandeira', async () => {
    await createCreditCard({
      userId: userA,
      accountId: accountA,
      name: 'Cartão sem bandeira',
      brand: null,
      limit: 50_000,
      closingDay: 1,
      dueDay: 10,
    })

    const card = (await listCreditCards(userA)).find((c) => c.name === 'Cartão sem bandeira')
    expect(card!.brand).toBeNull()
  })
})
