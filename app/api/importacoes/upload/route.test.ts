// A suíte roda em `environment: jsdom` (vitest.config.ts), mas jsdom expõe
// seu próprio `File`, que não é a mesma classe usada internamente por
// `Request#formData()` (undici/Node). Isso faz `arquivo instanceof File` na
// rota falhar mesmo com um upload válido. Rodar este arquivo em ambiente
// `node` alinha as duas realms e evita o falso negativo.
// @vitest-environment node
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// A autenticação de verdade (NextAuth + PrismaAdapter) não é o que este
// teste quer exercitar, e instanciá-la puxa configuração (providers OAuth,
// AUTH_SECRET) que não existe no ambiente de teste — mesma técnica de
// app/(app)/importacoes/[id]/actions.test.ts.
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))

import { auth } from '@/lib/auth'
import { POST } from './route'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/imports.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

const CABECALHO_FATURA = 'date,title,amount'
const CABECALHO_EXTRATO = 'data,valor,identificador,descrição'

function uploadRequest(campos: Record<string, string>, csv: string, nomeArquivo: string): Request {
  const form = new FormData()
  for (const [chave, valor] of Object.entries(campos)) {
    form.append(chave, valor)
  }
  form.append('arquivo', new File([csv], nomeArquivo, { type: 'text/csv' }))

  return new Request('http://localhost/api/importacoes/upload', {
    method: 'POST',
    body: form,
  })
}

describe('POST /api/importacoes/upload — detecção de parcelamento (integração)', () => {
  let userA: string
  let contaA: string
  let cardA: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `upload-a-${Date.now()}@exemplo.com` } })
    userA = a.id

    const conta = await prisma.account.create({
      data: { userId: userA, nome: 'Conta', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 0 },
    })
    contaA = conta.id

    const card = await prisma.creditCard.create({
      data: {
        userId: userA,
        accountId: contaA,
        nome: 'Cartão do teste de upload',
        limite: 500_000,
        diaFechamento: 20,
        diaVencimento: 27,
      },
    })
    cardA = card.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userA } })
    await prisma.$disconnect()
  })

  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue({ user: { id: userA } } as never)
  })

  it('fatura com "Parcela N/M" cria/liga o Installment e trunca a descrição', async () => {
    const csv = `${CABECALHO_FATURA}\n2026-07-10,Loja - Parcela 2/5,"100,00"`
    const request = uploadRequest(
      { tipoImportacao: 'fatura', destinoId: cardA },
      csv,
      'fatura-parcela.csv',
    )

    const resposta = await POST(request)
    const corpo = await resposta.json()
    expect(corpo.ok).toBe(true)

    const importado = await prisma.import.findUniqueOrThrow({
      where: { id: corpo.importId },
      include: { transactions: true },
    })
    expect(importado.transactions).toHaveLength(1)
    const transacao = importado.transactions[0]
    expect(transacao.descricao).toBe('Loja')
    expect(transacao.installmentId).not.toBeNull()

    const parcelamento = await prisma.installment.findUniqueOrThrow({
      where: { id: transacao.installmentId! },
    })
    expect(parcelamento.descricao).toBe('Loja')
    expect(parcelamento.numeroParcelas).toBe(5)
    expect(parcelamento.creditCardId).toBe(cardA)
  })

  it('fatura com descrição simples (sem "Parcela") não liga Installment', async () => {
    const csv = `${CABECALHO_FATURA}\n2026-07-11,Mercado,"50,00"`
    const request = uploadRequest(
      { tipoImportacao: 'fatura', destinoId: cardA },
      csv,
      'fatura-simples.csv',
    )

    const resposta = await POST(request)
    const corpo = await resposta.json()
    expect(corpo.ok).toBe(true)

    const importado = await prisma.import.findUniqueOrThrow({
      where: { id: corpo.importId },
      include: { transactions: true },
    })
    expect(importado.transactions[0].descricao).toBe('Mercado')
    expect(importado.transactions[0].installmentId).toBeNull()
  })

  it('reimportar a mesma fatura com "Parcela N/M" não duplica a transação (dedupe roda sobre a descrição já limpa)', async () => {
    const csv = `${CABECALHO_FATURA}\n2026-07-13,Shopee Webcontinental - Parcela 2/5,"120,00"`

    const primeiraRequisicao = uploadRequest(
      { tipoImportacao: 'fatura', destinoId: cardA },
      csv,
      'fatura-reimportar.csv',
    )
    const primeiraResposta = await POST(primeiraRequisicao)
    const primeiroCorpo = await primeiraResposta.json()
    expect(primeiroCorpo.ok).toBe(true)
    expect(primeiroCorpo.resumo.importadas).toBe(1)
    expect(primeiroCorpo.resumo.duplicadas).toBe(0)

    const primeiroImport = await prisma.import.findUniqueOrThrow({
      where: { id: primeiroCorpo.importId },
      include: { transactions: true },
    })
    expect(primeiroImport.transactions).toHaveLength(1)
    expect(primeiroImport.transactions[0].descricao).toBe('Shopee Webcontinental')

    // Reimportação: o CSV cru ainda tem o sufixo "- Parcela 2/5", mas a
    // linha gravada na primeira importação já não tem — a chave de dedupe
    // precisa comparar a descrição LIMPA em ambos os lados, senão a
    // reimportação inteira do arquivo passa pelo dedupe como se fosse nova
    // e duplica a compra parcelada.
    const segundaRequisicao = uploadRequest(
      { tipoImportacao: 'fatura', destinoId: cardA },
      csv,
      'fatura-reimportar.csv',
    )
    const segundaResposta = await POST(segundaRequisicao)
    const segundoCorpo = await segundaResposta.json()
    expect(segundoCorpo.ok).toBe(true)
    expect(segundoCorpo.resumo.importadas).toBe(0)
    expect(segundoCorpo.resumo.duplicadas).toBe(1)

    const totalTransacoes = await prisma.transaction.count({
      where: {
        userId: userA,
        creditCardId: cardA,
        descricao: 'Shopee Webcontinental',
      },
    })
    expect(totalTransacoes).toBe(1)

    // A mesma compra, vista duas vezes, também deve continuar ligada a um
    // único Installment — não a dois registros concorrentes.
    const parcelamentos = await prisma.installment.findMany({
      where: { userId: userA, creditCardId: cardA, descricao: 'Shopee Webcontinental' },
    })
    expect(parcelamentos).toHaveLength(1)
  })

  it('extrato com "Parcela N/M" no texto NÃO liga Installment (guarda de tipoImportacao/creditCardId)', async () => {
    const csv = `${CABECALHO_EXTRATO}\n2026-07-12,"-50,00",id1,Loja - Parcela 2/5`
    const request = uploadRequest(
      { tipoImportacao: 'extrato', destinoId: contaA },
      csv,
      'extrato-parcela.csv',
    )

    const resposta = await POST(request)
    const corpo = await resposta.json()
    expect(corpo.ok).toBe(true)

    const importado = await prisma.import.findUniqueOrThrow({
      where: { id: corpo.importId },
      include: { transactions: true },
    })
    expect(importado.transactions).toHaveLength(1)
    // A coincidência textual não é reinterpretada como parcelamento: a
    // descrição chega intacta, com o sufixo, e sem installmentId.
    expect(importado.transactions[0].descricao).toBe('Loja - Parcela 2/5')
    expect(importado.transactions[0].installmentId).toBeNull()
  })

  it('linhas importadas saem gravadas com merchantId, e a mesma loja aponta para o mesmo merchant', async () => {
    const csv = [
      CABECALHO_FATURA,
      '2026-08-01,IFD*IFOOD,"30,00"',
      '2026-08-02,PAG*IFOOD,"40,00"',
      '2026-08-03,***,"5,00"',
    ].join('\n')
    const request = uploadRequest(
      { tipoImportacao: 'fatura', destinoId: cardA },
      csv,
      'fatura-merchant.csv',
    )

    const resposta = await POST(request)
    const corpo = await resposta.json()
    expect(corpo.ok).toBe(true)

    const importado = await prisma.import.findUniqueOrThrow({
      where: { id: corpo.importId },
      include: { transactions: true },
    })
    expect(importado.transactions).toHaveLength(3)
    const porDescricao = (d: string) => importado.transactions.find((t) => t.descricao === d)!
    const a = porDescricao('IFD*IFOOD')
    const b = porDescricao('PAG*IFOOD')
    const semChave = porDescricao('***')

    expect(a.merchantId).not.toBeNull()
    expect(b.merchantId).toBe(a.merchantId)
    expect(semChave.merchantId).toBeNull()
    const merchant = await prisma.merchant.findUniqueOrThrow({ where: { id: a.merchantId! } })
    expect(merchant).toMatchObject({ userId: userA, merchantKey: 'ifood' })
  })
})
