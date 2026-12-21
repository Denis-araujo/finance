import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { exportUserData } from './userData'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

const HASH_SECRETO = 'hash-secreto-que-nao-pode-vazar'
const TOKEN_SECRETO = 'token-oauth-que-nao-pode-vazar'
const SESSION_SECRETO = 'session-token-que-nao-pode-vazar'

describe('lib/db/userData (integração)', () => {
  let userA: string
  let userB: string
  let userC: string

  beforeAll(async () => {
    const a = await prisma.user.create({
      data: { email: `export-a-${Date.now()}@exemplo.com`, passwordHash: HASH_SECRETO },
    })
    const b = await prisma.user.create({
      data: { email: `export-b-${Date.now()}@exemplo.com` },
    })
    // Sem perfil, sem conta, sem transação, sem meta — o caso "conta sem
    // nada" do teste de listas vazias.
    const c = await prisma.user.create({
      data: { email: `export-c-${Date.now()}@exemplo.com` },
    })
    userA = a.id
    userB = b.id
    userC = c.id

    await prisma.authAccount.create({
      data: {
        userId: userA,
        type: 'oauth',
        provider: 'google',
        providerAccountId: `conta-${Date.now()}`,
        access_token: TOKEN_SECRETO,
      },
    })

    await prisma.session.create({
      data: {
        userId: userA,
        sessionToken: SESSION_SECRETO,
        expires: new Date('2030-01-01T00:00:00Z'),
      },
    })

    await prisma.userProfile.create({
      data: {
        userId: userA,
        nome: 'Rafael',
        pais: 'BR',
        moedaBase: 'BRL',
        objetivo: 'ORGANIZAR',
        onboardingConcluido: true,
      },
    })

    const conta = await prisma.account.create({
      data: { userId: userA, nome: 'Conta corrente', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 500_000 },
    })
    const transacaoA = await prisma.transaction.create({
      data: {
        userId: userA,
        accountId: conta.id,
        data: new Date('2026-08-01T00:00:00Z'),
        valor: 12_345,
        descricao: 'Mercado',
        tipo: 'DESPESA',
      },
    })
    // Merchant do usuário A, ligado à transação dele.
    const merchantA = await prisma.merchant.create({
      data: { userId: userA, merchantKey: 'ifood', nomeExibicao: 'IFD*IFOOD' },
    })
    await prisma.transaction.update({
      where: { id: transacaoA.id },
      data: { merchantId: merchantA.id },
    })
    const meta = await prisma.goal.create({
      data: { userId: userA, nome: 'Reserva', valorAlvo: 6_000_000, valorAtual: 100_000 },
    })
    await prisma.goalContribution.create({
      data: { goalId: meta.id, valor: 100_000, data: new Date('2026-08-01T00:00:00Z') },
    })

    // Dado do outro usuário, para provar o recorte por userId.
    const contaB = await prisma.account.create({
      data: { userId: userB, nome: 'Conta do B', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 1 },
    })
    await prisma.transaction.create({
      data: {
        userId: userB,
        accountId: contaB.id,
        data: new Date('2026-08-01T00:00:00Z'),
        valor: 999,
        descricao: 'Transação do B',
        tipo: 'DESPESA',
      },
    })
    await prisma.merchant.create({
      data: { userId: userB, merchantKey: 'uber', nomeExibicao: 'UBER *TRIP' },
    })
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB, userC] } } })
    await prisma.$disconnect()
  })

  it('traz o domínio do usuário', async () => {
    const dados = await exportUserData(userA)

    expect(dados.perfil).toMatchObject({ nome: 'Rafael', moedaBase: 'BRL' })
    expect(dados.contas).toHaveLength(1)
    expect(dados.transacoes).toHaveLength(1)
    expect(dados.transacoes[0]).toMatchObject({ descricao: 'Mercado', valor: 12_345 })
    expect(dados.metas[0].contributions).toHaveLength(1)
  })

  it('traz os merchants e o merchantId das transações', async () => {
    const dados = await exportUserData(userA)

    expect(dados.merchants).toEqual([
      expect.objectContaining({ merchantKey: 'ifood', nomeExibicao: 'IFD*IFOOD' }),
    ])
    expect(dados.transacoes.some((t) => t.merchantId === dados.merchants[0].id)).toBe(true)
  })

  it('não vaza segredo de autenticação nenhum', async () => {
    const dados = await exportUserData(userA)
    const serializado = JSON.stringify(dados)

    // Este é o teste que justifica o `select` explícito de cada modelo. A
    // regressão clássica é trocar um select por um include conveniente e
    // levar o hash de senha junto, sem que nada quebre.
    expect(serializado).not.toContain(HASH_SECRETO)
    expect(serializado).not.toContain(TOKEN_SECRETO)
    expect(serializado).not.toContain(SESSION_SECRETO)
    expect(serializado).not.toContain('passwordHash')
    expect(serializado).not.toContain('access_token')
    expect(serializado).not.toContain('sessionToken')
  })

  it('não traz dado de outro usuário', async () => {
    const dados = await exportUserData(userA)

    expect(JSON.stringify(dados)).not.toContain('Transação do B')
    expect(dados.contas.every((conta) => conta.nome !== 'Conta do B')).toBe(true)
    expect(JSON.stringify(dados)).not.toContain('UBER *TRIP')
    expect(dados.merchants.every((m) => m.merchantKey !== 'uber')).toBe(true)
  })

  it('devolve listas vazias para conta sem nada', async () => {
    const dados = await exportUserData(userC)

    expect(dados.perfil).toBeNull()
    expect(dados.transacoes).toEqual([])
    expect(dados.metas).toEqual([])
    expect(dados.merchants).toEqual([])
  })
})
