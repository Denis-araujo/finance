import { describe, it, expect } from 'vitest'
import { computeNetWorth, type AccountBalance } from './netWorth'

function account(overrides: Partial<AccountBalance> = {}): AccountBalance {
  return {
    name: overrides.name ?? 'Conta corrente',
    institution: overrides.institution !== undefined ? overrides.institution : 'Nubank',
    type: overrides.type ?? 'CORRENTE',
    balance: overrides.balance ?? 100_000,
  }
}

describe('computeNetWorth', () => {
  it('devolve tudo zerado para lista vazia', () => {
    expect(computeNetWorth([])).toEqual({
      total: 0,
      invested: 0,
      savings: 0,
      available: 0,
      byInstitution: [],
    })
  })

  it('soma todas as contas no total', () => {
    const result = computeNetWorth([
      account({ balance: 100_000, type: 'CORRENTE' }),
      account({ balance: 50_000, type: 'INVESTIMENTO' }),
    ])
    expect(result.total).toBe(150_000)
  })

  it('separa investido, reserva e disponível por tipo de conta', () => {
    const result = computeNetWorth([
      account({ balance: 100_000, type: 'CORRENTE' }),
      account({ balance: 20_000, type: 'CARTEIRA' }),
      account({ balance: 70_000, type: 'POUPANCA' }),
      account({ balance: 300_000, type: 'INVESTIMENTO' }),
    ])

    expect(result.invested).toBe(300_000)
    expect(result.savings).toBe(70_000)
    // Disponível é CORRENTE + CARTEIRA; poupança e investimento ficam de fora.
    expect(result.available).toBe(120_000)
    expect(result.total).toBe(490_000)
  })

  it('agrupa o disponível por instituição', () => {
    const result = computeNetWorth([
      account({ institution: 'Nubank', balance: 100_000 }),
      account({ institution: 'Itaú', balance: 40_000 }),
      account({ institution: 'Nubank', balance: 25_000, type: 'CARTEIRA' }),
    ])

    expect(result.byInstitution).toEqual([
      { label: 'Nubank', amount: 125_000 },
      { label: 'Itaú', amount: 40_000 },
    ])
  })

  it('não inclui investimento nem poupança no detalhamento por instituição', () => {
    const result = computeNetWorth([
      account({ institution: 'Nubank', balance: 100_000, type: 'CORRENTE' }),
      account({ institution: 'XP', balance: 500_000, type: 'INVESTIMENTO' }),
    ])

    expect(result.byInstitution).toEqual([{ label: 'Nubank', amount: 100_000 }])
  })

  it('usa o nome da conta quando não há instituição cadastrada', () => {
    const result = computeNetWorth([
      account({ institution: null, name: 'Dinheiro na carteira', type: 'CARTEIRA', balance: 5_000 }),
    ])

    expect(result.byInstitution).toEqual([{ label: 'Dinheiro na carteira', amount: 5_000 }])
  })

  it('aceita saldo negativo sem tratamento especial', () => {
    const result = computeNetWorth([account({ balance: -3_000 })])
    expect(result.total).toBe(-3_000)
    expect(result.available).toBe(-3_000)
  })
})
