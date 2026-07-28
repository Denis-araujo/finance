import { describe, it, expect } from 'vitest'
import { upcomingInstallments, committedAmount, type InstallmentInput } from './installments'

function item(overrides: Partial<InstallmentInput> = {}): InstallmentInput {
  return {
    id: overrides.id ?? 'inst-1',
    creditCardId: overrides.creditCardId ?? 'card-1',
    description: overrides.description ?? 'Shopee *Webcontinental',
    totalCount: overrides.totalCount ?? 5,
    installmentAmount: overrides.installmentAmount ?? 7_659,
    seenCount: overrides.seenCount ?? 2,
  }
}

describe('upcomingInstallments', () => {
  it('devolve lista vazia sem parcelamentos', () => {
    expect(upcomingInstallments([])).toEqual([])
  })

  it('calcula a próxima parcela e o que falta', () => {
    const [row] = upcomingInstallments([item({ totalCount: 5, seenCount: 2, installmentAmount: 10_000 })])

    expect(row.nextNumber).toBe(3)
    expect(row.remainingCount).toBe(3)
    expect(row.remainingAmount).toBe(30_000)
  })

  it('omite parcelamento já quitado', () => {
    expect(upcomingInstallments([item({ totalCount: 5, seenCount: 5 })])).toEqual([])
  })

  it('omite parcelamento com mais parcelas vistas que o total', () => {
    // Não deveria acontecer, mas dado inconsistente não pode virar linha
    // com "restam -1 parcelas".
    expect(upcomingInstallments([item({ totalCount: 3, seenCount: 4 })])).toEqual([])
  })

  it('ordena do maior valor restante para o menor', () => {
    const rows = upcomingInstallments([
      item({ id: 'pequeno', totalCount: 2, seenCount: 1, installmentAmount: 1_000 }),
      item({ id: 'grande', totalCount: 12, seenCount: 1, installmentAmount: 5_000 }),
    ])

    expect(rows.map((r) => r.id)).toEqual(['grande', 'pequeno'])
  })

  it('preserva descrição e cartão', () => {
    const [row] = upcomingInstallments([
      item({ description: 'Smiles Club', creditCardId: 'card-9' }),
    ])

    expect(row.description).toBe('Smiles Club')
    expect(row.creditCardId).toBe('card-9')
  })
})

describe('committedAmount', () => {
  it('devolve 0 sem parcelamentos', () => {
    expect(committedAmount([])).toBe(0)
  })

  it('soma o que falta de todos os parcelamentos', () => {
    const total = committedAmount([
      item({ totalCount: 5, seenCount: 2, installmentAmount: 10_000 }),
      item({ totalCount: 3, seenCount: 1, installmentAmount: 5_000 }),
    ])

    expect(total).toBe(30_000 + 10_000)
  })

  it('não conta parcelamento quitado', () => {
    expect(committedAmount([item({ totalCount: 4, seenCount: 4 })])).toBe(0)
  })

  it('não devolve valor negativo com dado inconsistente', () => {
    expect(committedAmount([item({ totalCount: 2, seenCount: 5 })])).toBe(0)
  })
})
