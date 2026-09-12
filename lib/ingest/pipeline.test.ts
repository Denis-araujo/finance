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
