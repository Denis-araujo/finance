import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { listInstallments, findOrCreateInstallment } from './installments'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/installments (integração)', () => {
  let userA: string
  let userB: string
  let cardA: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `inst-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `inst-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const account = await prisma.account.create({
      data: { userId: userA, nome: 'Conta', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 0 },
    })
    const card = await prisma.creditCard.create({
      data: {
        userId: userA,
        accountId: account.id,
        nome: 'Cartão',
        limite: 500_000,
        diaFechamento: 20,
        diaVencimento: 27,
      },
    })
    cardA = card.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('cria o parcelamento e infere valorTotal e primeiraData', async () => {
    const id = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Shopee Webcontinental',
      totalCount: 5,
      installmentAmount: 10_000,
      currentNumber: 3,
      transactionDate: new Date('2026-07-15T00:00:00Z'),
    })

    const record = await prisma.installment.findUniqueOrThrow({ where: { id } })

    expect(record.numeroParcelas).toBe(5)
    // valorTotal é estimado: parcela × total.
    expect(record.valorTotal).toBe(50_000)
    // Parcela 3 em julho significa que a primeira foi em maio.
    expect(record.primeiraData).toEqual(new Date('2026-05-15T00:00:00Z'))
  })

  it('reaproveita o parcelamento existente em vez de criar outro', async () => {
    const first = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Loja Repetida',
      totalCount: 4,
      installmentAmount: 5_000,
      currentNumber: 2,
      transactionDate: new Date('2026-07-10T00:00:00Z'),
    })

    const second = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Loja Repetida',
      totalCount: 4,
      installmentAmount: 5_000,
      currentNumber: 3,
      transactionDate: new Date('2026-08-10T00:00:00Z'),
    })

    expect(second).toBe(first)

    const count = await prisma.installment.count({
      where: { userId: userA, descricao: 'Loja Repetida' },
    })
    expect(count).toBe(1)
  })

  it('trata total de parcelas diferente como compra diferente', async () => {
    const a = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Mesma Loja',
      totalCount: 3,
      installmentAmount: 1_000,
      currentNumber: 1,
      transactionDate: new Date('2026-07-01T00:00:00Z'),
    })
    const b = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Mesma Loja',
      totalCount: 6,
      installmentAmount: 1_000,
      currentNumber: 1,
      transactionDate: new Date('2026-07-01T00:00:00Z'),
    })

    expect(b).not.toBe(a)
  })

  it('limita o dia ao último do mês ao recuar (31 de março → fevereiro)', async () => {
    const id = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Compra Fim de Mês',
      totalCount: 3,
      installmentAmount: 2_000,
      currentNumber: 2,
      transactionDate: new Date('2026-03-31T00:00:00Z'),
    })

    const record = await prisma.installment.findUniqueOrThrow({ where: { id } })
    expect(record.primeiraData).toEqual(new Date('2026-02-28T00:00:00Z'))
  })

  it('conta só as transações CONFIRMADA como parcelas vistas', async () => {
    const id = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Com Pendente',
      totalCount: 5,
      installmentAmount: 3_000,
      currentNumber: 1,
      transactionDate: new Date('2026-07-05T00:00:00Z'),
    })

    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-07-05T00:00:00Z'),
        valor: 3_000,
        descricao: 'Com Pendente',
        tipo: 'DESPESA',
        status: 'CONFIRMADA',
        creditCardId: cardA,
        installmentId: id,
      },
    })
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-08-05T00:00:00Z'),
        valor: 3_000,
        descricao: 'Com Pendente',
        tipo: 'DESPESA',
        status: 'PENDENTE_REVISAO',
        creditCardId: cardA,
        installmentId: id,
      },
    })

    const row = (await listInstallments(userA)).find((i) => i.description === 'Com Pendente')

    expect(row).toBeDefined()
    expect(row!.confirmedDates).toEqual([new Date('2026-07-05T00:00:00Z')])
    expect(row!.installmentAmount).toBe(3_000)
  })

  it('infere primeiraData corretamente quando a parcela 2 é a primeira confirmada', async () => {
    const id = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Primeira Confirmada Nao E A Um',
      totalCount: 5,
      installmentAmount: 10_000,
      currentNumber: 2,
      transactionDate: new Date('2026-07-15T00:00:00Z'),
    })

    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-07-15T00:00:00Z'),
        valor: 10_000,
        descricao: 'Primeira Confirmada Nao E A Um',
        tipo: 'DESPESA',
        status: 'CONFIRMADA',
        creditCardId: cardA,
        installmentId: id,
      },
    })

    const row = (await listInstallments(userA)).find(
      (i) => i.description === 'Primeira Confirmada Nao E A Um',
    )

    expect(row).toBeDefined()
    // currentNumber: 2 em julho → primeiraData recua 1 mês → junho.
    expect(row!.firstInstallmentDate).toEqual(new Date('2026-06-15T00:00:00Z'))
    expect(row!.confirmedDates).toEqual([new Date('2026-07-15T00:00:00Z')])
  })

  it('não lista parcelamento sem nenhuma transação confirmada', async () => {
    await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Orfao Sem Transacao',
      totalCount: 3,
      installmentAmount: 1_000,
      currentNumber: 1,
      transactionDate: new Date('2026-07-01T00:00:00Z'),
    })

    const descriptions = (await listInstallments(userA)).map((i) => i.description)
    expect(descriptions).not.toContain('Orfao Sem Transacao')
  })

  it('não devolve parcelamento de outro usuário', async () => {
    expect(await listInstallments(userB)).toEqual([])
  })
})
