import { describe, it, expect, vi } from 'vitest'
import { runIngestionPipeline } from './pipeline'
import type { Porta } from './types'
import type { LinhaImportada } from '@/lib/import/tipos'

function linha(overrides: Partial<LinhaImportada> = {}): LinhaImportada {
  return {
    data: overrides.data ?? new Date('2026-07-20'),
    valor: overrides.valor ?? 3450,
    descricao: overrides.descricao ?? 'Supermercado',
    tipo: overrides.tipo ?? 'DESPESA',
  }
}

function fakePortas(overrides: Partial<Porta> = {}): Porta {
  return {
    buscarExistentesNoPeriodo: vi.fn().mockResolvedValue([]),
    listUserRules: vi.fn().mockResolvedValue([]),
    findOrCreateInstallment: vi.fn().mockResolvedValue('installment-fake-id'),
    findOrCreateMerchant: vi.fn().mockResolvedValue('merchant-fake-id'),
    ...overrides,
  }
}

describe('runIngestionPipeline', () => {
  it('extrato simples: sem regra, sem duplicata, sem parcelamento', async () => {
    const portas = fakePortas()

    const resultado = await runIngestionPipeline(
      [linha()],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.duplicadas).toBe(0)
    expect(resultado.linhasParaGravar).toHaveLength(1)
    expect(resultado.linhasParaGravar[0]).toMatchObject({
      descricao: 'Supermercado',
      valor: 3450,
      categoryId: null,
    })
  })

  it('fatura com "Parcela N/M" limpa a descrição e resolve o installmentId via a Porta', async () => {
    const portas = fakePortas()

    const resultado = await runIngestionPipeline(
      [linha({ descricao: 'Loja - Parcela 2/5', valor: 10000 })],
      { userId: 'user-1', destino: { creditCardId: 'cartao-1' }, tipoImportacao: 'fatura' },
      portas,
    )

    expect(resultado.linhasParaGravar).toHaveLength(1)
    expect(resultado.linhasParaGravar[0].descricao).toBe('Loja')
    expect(resultado.linhasParaGravar[0].installmentId).toBe('installment-fake-id')
    expect(portas.findOrCreateInstallment).toHaveBeenCalledWith({
      userId: 'user-1',
      creditCardId: 'cartao-1',
      description: 'Loja',
      totalCount: 5,
      installmentAmount: 10000,
      currentNumber: 2,
      transactionDate: linha().data,
    })
  })

  it('extrato com "Parcela N/M" no texto não aciona parcelamento (guarda de tipoImportacao)', async () => {
    const portas = fakePortas()

    const resultado = await runIngestionPipeline(
      [linha({ descricao: 'Loja - Parcela 2/5' })],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.linhasParaGravar[0].descricao).toBe('Loja - Parcela 2/5')
    expect(resultado.linhasParaGravar[0].installmentId).toBeUndefined()
    expect(portas.findOrCreateInstallment).not.toHaveBeenCalled()
  })

  it('descarta linha que já existe no período, contando como duplicada', async () => {
    const portas = fakePortas({
      buscarExistentesNoPeriodo: vi
        .fn()
        .mockResolvedValue([{ data: new Date('2026-07-20'), valor: 3450, descricao: 'Supermercado' }]),
    })

    const resultado = await runIngestionPipeline(
      [linha()],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.duplicadas).toBe(1)
    expect(resultado.linhasParaGravar).toHaveLength(0)
  })

  it('linha sem CategoryRule que a alcance nasce com categoryId null', async () => {
    const portas = fakePortas({
      listUserRules: vi.fn().mockResolvedValue([
        { padraoDescricao: 'outra loja', categoryId: 'categoria-x', ativa: true, tipoCategoria: 'DESPESA' },
      ]),
    })

    const resultado = await runIngestionPipeline(
      [linha()],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.linhasParaGravar[0].categoryId).toBeNull()
  })

  it('aplica a regra do usuário cujo padrão bate com a descrição', async () => {
    const portas = fakePortas({
      listUserRules: vi.fn().mockResolvedValue([
        { padraoDescricao: 'supermercado', categoryId: 'categoria-mercado', ativa: true, tipoCategoria: 'DESPESA' },
      ]),
    })

    const resultado = await runIngestionPipeline(
      [linha()],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.linhasParaGravar[0].categoryId).toBe('categoria-mercado')
  })
})

describe('runIngestionPipeline — resolução de Merchant', () => {
  const extrato = { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' } as const

  it('linha nova recebe merchantId resolvido pela chave normalizada', async () => {
    const portas = fakePortas()
    const r = await runIngestionPipeline([linha({ descricao: 'IFD*IFOOD' })], extrato, portas)
    expect(r.linhasParaGravar[0].merchantId).toBe('merchant-fake-id')
    expect(portas.findOrCreateMerchant).toHaveBeenCalledWith({
      userId: 'user-1', merchantKey: 'ifood', nomeExibicao: 'IFD*IFOOD',
    })
  })

  it('mesma chave no mesmo arquivo chama a porta uma vez só', async () => {
    const portas = fakePortas()
    await runIngestionPipeline(
      [linha({ descricao: 'IFD*IFOOD', valor: 100 }), linha({ descricao: 'PAG*IFOOD', valor: 200 })],
      extrato, portas,
    )
    expect(portas.findOrCreateMerchant).toHaveBeenCalledTimes(1)
  })

  it('descrição sem chave possível sai com merchantId null, sem chamar a porta (Review Focus 3)', async () => {
    const portas = fakePortas()
    const r = await runIngestionPipeline([linha({ descricao: '***' })], extrato, portas)
    expect(r.linhasParaGravar).toHaveLength(1)
    expect(r.linhasParaGravar[0].merchantId).toBeNull()
    expect(portas.findOrCreateMerchant).not.toHaveBeenCalled()
  })

  it('linha de RECEITA também ganha merchant (Review Focus 4)', async () => {
    const portas = fakePortas()
    const r = await runIngestionPipeline([linha({ descricao: 'NETFLIX.COM', tipo: 'RECEITA' })], extrato, portas)
    expect(r.linhasParaGravar[0].merchantId).toBe('merchant-fake-id')
  })

  it('linha duplicada não resolve merchant (Review Focus 5)', async () => {
    const l = linha({ descricao: 'IFD*IFOOD' })
    const portas = fakePortas({
      buscarExistentesNoPeriodo: vi.fn().mockResolvedValue([{ data: l.data, valor: l.valor, descricao: l.descricao }]),
    })
    const r = await runIngestionPipeline([l], extrato, portas)
    expect(r.duplicadas).toBe(1)
    expect(portas.findOrCreateMerchant).not.toHaveBeenCalled()
  })

  it('parcela usa a descrição já limpa para a chave e o nomeExibicao', async () => {
    const portas = fakePortas()
    await runIngestionPipeline(
      [linha({ descricao: 'Loja - Parcela 2/5' })],
      { userId: 'user-1', destino: { creditCardId: 'cartao-1' }, tipoImportacao: 'fatura' },
      portas,
    )
    expect(portas.findOrCreateMerchant).toHaveBeenCalledWith({ userId: 'user-1', merchantKey: 'loja', nomeExibicao: 'Loja' })
  })

  it('a categoria continua vindo da regra sobre a descrição, como antes', async () => {
    const portas = fakePortas({
      listUserRules: vi.fn().mockResolvedValue([
        { padraoDescricao: 'ifd*ifood', categoryId: 'cat-alim', ativa: true, tipoCategoria: 'DESPESA' },
      ]),
    })
    const r = await runIngestionPipeline([linha({ descricao: 'IFD*IFOOD' })], extrato, portas)
    expect(r.linhasParaGravar[0].categoryId).toBe('cat-alim')
  })

  it('erro da porta de merchant propaga', async () => {
    const portas = fakePortas({ findOrCreateMerchant: vi.fn().mockRejectedValue(new Error('db fora')) })
    await expect(runIngestionPipeline([linha()], extrato, portas)).rejects.toThrow('db fora')
  })
})
