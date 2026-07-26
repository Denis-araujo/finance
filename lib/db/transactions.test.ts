import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { prisma as prismaApp } from './client'
import { createTransaction, recategorize } from './transactions'

// Teste de integração: bate no Postgres de verdade (echo_test), não no
// echo do desenvolvedor — mesma técnica de e2e/nucleo-financeiro.spec.ts,
// para nunca sujar o banco de dev independente do DATABASE_URL do .env.
// O DATABASE_URL que `createTransaction`/`recategorize` usam (via
// lib/db/client) vem do `test.env` do vitest.config.ts, apontando pro mesmo
// echo_test desta conexão.
// Requer o Postgres local rodando (docker compose up -d).
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/transactions (integração)', () => {
  let userA: string
  let userB: string
  let contaA: string
  let categoriaDespesaA: string
  let categoriaReceitaA: string
  let categoriaB: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `integ-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `integ-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const conta = await prisma.account.create({
      data: {
        userId: userA,
        nome: 'Conta teste',
        tipo: 'CORRENTE',
        moeda: 'BRL',
        saldoAtual: 10_000,
      },
    })
    contaA = conta.id

    const catDespesa = await prisma.category.create({
      data: { userId: userA, nome: 'Despesa teste', icone: '💸', cor: '#000', tipo: 'DESPESA' },
    })
    categoriaDespesaA = catDespesa.id

    const catReceita = await prisma.category.create({
      data: { userId: userA, nome: 'Receita teste', icone: '💰', cor: '#000', tipo: 'RECEITA' },
    })
    categoriaReceitaA = catReceita.id

    const catB = await prisma.category.create({
      data: {
        userId: userB,
        nome: 'Categoria de outro usuário',
        icone: '👤',
        cor: '#000',
        tipo: 'DESPESA',
      },
    })
    categoriaB = catB.id
  })

  afterAll(async () => {
    await prisma.user.delete({ where: { id: userA } })
    await prisma.user.delete({ where: { id: userB } })
    await prisma.$disconnect()
    await prismaApp.$disconnect()
  })

  describe('createTransaction', () => {
    it('rejeita categoria de outro usuário', async () => {
      await expect(
        createTransaction({
          userId: userA,
          descricao: 'Teste',
          valor: 100,
          data: new Date('2026-01-01'),
          tipo: 'DESPESA',
          categoryId: categoriaB,
          accountId: contaA,
          creditCardId: null,
        }),
      ).rejects.toThrow('Categoria não encontrada.')
    })

    it('rejeita categoria de tipo incompatível', async () => {
      await expect(
        createTransaction({
          userId: userA,
          descricao: 'Teste',
          valor: 100,
          data: new Date('2026-01-01'),
          tipo: 'DESPESA',
          categoryId: categoriaReceitaA,
          accountId: contaA,
          creditCardId: null,
        }),
      ).rejects.toThrow('Categoria não encontrada.')
    })

    it('rejeita conta de outro usuário', async () => {
      const contaDeB = await prisma.account.create({
        data: { userId: userB, nome: 'Conta de B', tipo: 'CORRENTE', moeda: 'BRL' },
      })
      await expect(
        createTransaction({
          userId: userA,
          descricao: 'Teste',
          valor: 100,
          data: new Date('2026-01-01'),
          tipo: 'DESPESA',
          categoryId: null,
          accountId: contaDeB.id,
          creditCardId: null,
        }),
      ).rejects.toThrow('Conta não encontrada.')
      await prisma.account.delete({ where: { id: contaDeB.id } })
    })

    it('cria a transação e diminui o saldo da conta ao registrar uma despesa', async () => {
      const antes = await prisma.account.findUniqueOrThrow({ where: { id: contaA } })
      await createTransaction({
        userId: userA,
        descricao: 'Compra',
        valor: 500,
        data: new Date('2026-01-02'),
        tipo: 'DESPESA',
        categoryId: categoriaDespesaA,
        accountId: contaA,
        creditCardId: null,
      })
      const depois = await prisma.account.findUniqueOrThrow({ where: { id: contaA } })
      expect(depois.saldoAtual).toBe(antes.saldoAtual - 500)
    })

    it('aumenta o saldo da conta ao registrar uma receita', async () => {
      const antes = await prisma.account.findUniqueOrThrow({ where: { id: contaA } })
      await createTransaction({
        userId: userA,
        descricao: 'Depósito',
        valor: 300,
        data: new Date('2026-01-03'),
        tipo: 'RECEITA',
        categoryId: categoriaReceitaA,
        accountId: contaA,
        creditCardId: null,
      })
      const depois = await prisma.account.findUniqueOrThrow({ where: { id: contaA } })
      expect(depois.saldoAtual).toBe(antes.saldoAtual + 300)
    })
  })

  describe('recategorize', () => {
    it('rejeita categoria de outro usuário', async () => {
      const tx = await createTransaction({
        userId: userA,
        descricao: 'Teste recategorização',
        valor: 100,
        data: new Date('2026-01-04'),
        tipo: 'DESPESA',
        categoryId: categoriaDespesaA,
        accountId: contaA,
        creditCardId: null,
      })
      const resultado = await recategorize(tx.id, userA, categoriaB)
      expect(resultado).toBe(false)
    })

    it('rejeita categoria de tipo incompatível', async () => {
      const tx = await createTransaction({
        userId: userA,
        descricao: 'Teste recategorização 2',
        valor: 100,
        data: new Date('2026-01-05'),
        tipo: 'DESPESA',
        categoryId: categoriaDespesaA,
        accountId: contaA,
        creditCardId: null,
      })
      const resultado = await recategorize(tx.id, userA, categoriaReceitaA)
      expect(resultado).toBe(false)
    })

    it('recategoriza com sucesso quando a categoria é do mesmo tipo e pertence ao usuário', async () => {
      const outraDespesa = await prisma.category.create({
        data: { userId: userA, nome: 'Outra despesa', icone: '🛒', cor: '#000', tipo: 'DESPESA' },
      })
      const tx = await createTransaction({
        userId: userA,
        descricao: 'Teste recategorização 3',
        valor: 100,
        data: new Date('2026-01-06'),
        tipo: 'DESPESA',
        categoryId: categoriaDespesaA,
        accountId: contaA,
        creditCardId: null,
      })
      const resultado = await recategorize(tx.id, userA, outraDespesa.id)
      expect(resultado).toBe(true)
    })

    it('não deixa um usuário recategorizar a transação de outro', async () => {
      const tx = await createTransaction({
        userId: userA,
        descricao: 'Teste recategorização 4',
        valor: 100,
        data: new Date('2026-01-07'),
        tipo: 'DESPESA',
        categoryId: categoriaDespesaA,
        accountId: contaA,
        creditCardId: null,
      })
      const resultado = await recategorize(tx.id, userB, categoriaB)
      expect(resultado).toBe(false)
    })
  })
})
