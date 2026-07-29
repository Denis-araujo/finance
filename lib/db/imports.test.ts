import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import {
  createImportComLinhas,
  getImportComLinhas,
  buscarExistentesNoPeriodo,
  deleteImportRow,
  confirmImport,
} from './imports'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/transactions.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/imports (integração)', () => {
  let userA: string
  let userB: string
  let contaA: string
  let categoriaA: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `imp-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `imp-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const conta = await prisma.account.create({
      data: { userId: userA, nome: 'Conta', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 100_000 },
    })
    contaA = conta.id

    const cat = await prisma.category.create({
      data: { userId: userA, nome: 'Alimentação', icone: '🍽️', cor: '#000', tipo: 'DESPESA' },
    })
    categoriaA = cat.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('cria o import com as linhas pendentes de revisão', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'extrato.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 2,
      linhas: [
        { data: new Date('2026-07-20'), valor: 1000, descricao: 'A', tipo: 'DESPESA', categoryId: categoriaA },
        { data: new Date('2026-07-21'), valor: 2000, descricao: 'B', tipo: 'DESPESA', categoryId: null },
      ],
    })

    const registro = await getImportComLinhas(importId, userA)
    expect(registro).not.toBeNull()
    expect(registro!.status).toBe('AGUARDANDO_REVISAO')
    expect(registro!.totalImportadas).toBe(2)
    // totalRevisao conta as linhas que nenhuma regra categorizou.
    expect(registro!.totalRevisao).toBe(1)
    expect(registro!.transactions).toHaveLength(2)
    expect(registro!.transactions.every((t) => t.status === 'PENDENTE_REVISAO')).toBe(true)
    expect(registro!.transactions.every((t) => t.origem === 'IMPORTADA')).toBe(true)
  })

  it('nasce concluído quando não sobrou nenhuma linha (tudo era duplicata)', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'so-duplicatas.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 3,
      linhas: [],
    })

    const registro = await getImportComLinhas(importId, userA)
    expect(registro!.status).toBe('CONCLUIDA')
    expect(registro!.totalImportadas).toBe(0)
    expect(registro!.transactions).toHaveLength(0)
  })

  it('não devolve import de outro usuário', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'x.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-07-20'), valor: 500, descricao: 'X', tipo: 'DESPESA', categoryId: null },
      ],
    })

    expect(await getImportComLinhas(importId, userB)).toBeNull()
  })

  it('não altera saldo da conta ao criar o import', async () => {
    const antes = await prisma.account.findUniqueOrThrow({ where: { id: contaA } })

    await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'y.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-07-22'), valor: 5000, descricao: 'Y', tipo: 'DESPESA', categoryId: null },
      ],
    })

    const depois = await prisma.account.findUniqueOrThrow({ where: { id: contaA } })
    expect(depois.saldoAtual).toBe(antes.saldoAtual)
  })

  it('buscarExistentesNoPeriodo só devolve transações da conta no intervalo', async () => {
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-08-10'),
        valor: 777,
        descricao: 'Dentro',
        tipo: 'DESPESA',
        accountId: contaA,
      },
    })
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-09-10'),
        valor: 888,
        descricao: 'Fora',
        tipo: 'DESPESA',
        accountId: contaA,
      },
    })

    const encontradas = await buscarExistentesNoPeriodo(
      userA,
      { accountId: contaA },
      new Date('2026-08-01'),
      new Date('2026-08-31'),
    )

    expect(encontradas.map((t) => t.descricao)).toContain('Dentro')
    expect(encontradas.map((t) => t.descricao)).not.toContain('Fora')
  })

  it('deleteImportRow remove a linha sem tocar no saldo', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'z.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-07-23'), valor: 4000, descricao: 'Z', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const registro = await getImportComLinhas(importId, userA)
    const saldoAntes = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual

    expect(await deleteImportRow(registro!.transactions[0].id, userA)).toBe(true)

    const depois = await getImportComLinhas(importId, userA)
    expect(depois!.transactions).toHaveLength(0)
    const saldoDepois = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual
    expect(saldoDepois).toBe(saldoAntes)
  })

  it('deleteImportRow não remove linha de outro usuário', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'w.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-07-24'), valor: 100, descricao: 'W', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const registro = await getImportComLinhas(importId, userA)

    expect(await deleteImportRow(registro!.transactions[0].id, userB)).toBe(false)
  })

  it('deleteImportRow de linha categorizada decrementa só totalImportadas', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'contadores-categorizada.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 2,
      linhas: [
        { data: new Date('2026-11-01'), valor: 100, descricao: 'Cat', tipo: 'DESPESA', categoryId: categoriaA },
        { data: new Date('2026-11-02'), valor: 200, descricao: 'SemCat', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const antes = await getImportComLinhas(importId, userA)
    const linhaCategorizada = antes!.transactions.find((t) => t.descricao === 'Cat')!

    expect(await deleteImportRow(linhaCategorizada.id, userA)).toBe(true)

    const depois = await getImportComLinhas(importId, userA)
    expect(depois!.totalImportadas).toBe(antes!.totalImportadas - 1)
    expect(depois!.totalRevisao).toBe(antes!.totalRevisao)
  })

  it('deleteImportRow de linha sem categoria decrementa totalImportadas e totalRevisao', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'contadores-sem-categoria.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 2,
      linhas: [
        { data: new Date('2026-11-03'), valor: 100, descricao: 'Cat2', tipo: 'DESPESA', categoryId: categoriaA },
        { data: new Date('2026-11-04'), valor: 200, descricao: 'SemCat2', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const antes = await getImportComLinhas(importId, userA)
    const linhaSemCategoria = antes!.transactions.find((t) => t.descricao === 'SemCat2')!

    expect(await deleteImportRow(linhaSemCategoria.id, userA)).toBe(true)

    const depois = await getImportComLinhas(importId, userA)
    expect(depois!.totalImportadas).toBe(antes!.totalImportadas - 1)
    expect(depois!.totalRevisao).toBe(antes!.totalRevisao - 1)
  })

  it('deleteImportRow de linha inexistente/alheia não altera contadores', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'contadores-inalterados.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-11-05'), valor: 100, descricao: 'Intacta', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const antes = await getImportComLinhas(importId, userA)
    const linha = antes!.transactions[0]

    expect(await deleteImportRow('id-que-nao-existe', userA)).toBe(false)
    expect(await deleteImportRow(linha.id, userB)).toBe(false)

    const depois = await getImportComLinhas(importId, userA)
    expect(depois!.totalImportadas).toBe(antes!.totalImportadas)
    expect(depois!.totalRevisao).toBe(antes!.totalRevisao)
    expect(depois!.transactions).toHaveLength(1)
  })

  it('confirmImport confirma as linhas e ajusta o saldo pelo líquido', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'confirma.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 2,
      linhas: [
        { data: new Date('2026-10-01'), valor: 10_000, descricao: 'Entrada', tipo: 'RECEITA', categoryId: null },
        { data: new Date('2026-10-02'), valor: 4_000, descricao: 'Saída', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const saldoAntes = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual

    expect(await confirmImport(importId, userA)).toBe(true)

    const registro = await getImportComLinhas(importId, userA)
    expect(registro!.status).toBe('CONCLUIDA')
    expect(registro!.transactions.every((t) => t.status === 'CONFIRMADA')).toBe(true)

    const saldoDepois = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual
    expect(saldoDepois).toBe(saldoAntes + 10_000 - 4_000)
  })

  it('confirmImport recusa import já concluído', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'duas-vezes.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-10-05'), valor: 1_000, descricao: 'Uma vez', tipo: 'DESPESA', categoryId: null },
      ],
    })
    expect(await confirmImport(importId, userA)).toBe(true)

    const saldoDepoisDaPrimeira = (
      await prisma.account.findUniqueOrThrow({ where: { id: contaA } })
    ).saldoAtual

    expect(await confirmImport(importId, userA)).toBe(false)

    const saldoFinal = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual
    expect(saldoFinal).toBe(saldoDepoisDaPrimeira)
  })

  it('confirmImport confirma um import esvaziado durante a revisão (todas as linhas excluídas)', async () => {
    // Regressão: diferente do import que já nasce com 0 linhas (nasce
    // CONCLUIDA), um import esvaziado por `deleteImportRow` durante a
    // revisão continua AGUARDANDO_REVISAO. `confirmImport` precisa aceitar
    // esse caso e simplesmente não ajustar saldo, já que não sobrou linha.
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'esvaziado-na-revisao.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-10-07'), valor: 1_500, descricao: 'Será excluída', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const registro = await getImportComLinhas(importId, userA)
    expect(await deleteImportRow(registro!.transactions[0].id, userA)).toBe(true)

    const antesDeConfirmar = await getImportComLinhas(importId, userA)
    expect(antesDeConfirmar!.status).toBe('AGUARDANDO_REVISAO')
    expect(antesDeConfirmar!.transactions).toHaveLength(0)
    const saldoAntes = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual

    expect(await confirmImport(importId, userA)).toBe(true)

    const depois = await getImportComLinhas(importId, userA)
    expect(depois!.status).toBe('CONCLUIDA')
    const saldoDepois = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual
    expect(saldoDepois).toBe(saldoAntes)
  })

  it('confirmImport recusa import de outro usuário', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'alheio.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-10-06'), valor: 1_000, descricao: 'Alheio', tipo: 'DESPESA', categoryId: null },
      ],
    })

    expect(await confirmImport(importId, userB)).toBe(false)
  })

  it('grava o installmentId quando a linha faz parte de um parcelamento', async () => {
    const card = await prisma.creditCard.create({
      data: {
        userId: userA,
        accountId: contaA,
        nome: 'Cartão do teste de parcela',
        limite: 100_000,
        diaFechamento: 20,
        diaVencimento: 27,
      },
    })
    const installment = await prisma.installment.create({
      data: {
        userId: userA,
        creditCardId: card.id,
        descricao: 'Compra parcelada',
        valorTotal: 30_000,
        numeroParcelas: 3,
        primeiraData: new Date('2026-07-01T00:00:00Z'),
      },
    })

    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'fatura.csv',
      formato: 'csv',
      destino: { creditCardId: card.id },
      totalLinhas: 1,
      linhas: [
        {
          data: new Date('2026-07-10T00:00:00Z'),
          valor: 10_000,
          descricao: 'Compra parcelada',
          tipo: 'DESPESA',
          categoryId: null,
          installmentId: installment.id,
        },
      ],
    })

    const record = await getImportComLinhas(importId, userA)
    expect(record!.transactions[0].installmentId).toBe(installment.id)
  })
})
