import { describe, it, expect } from 'vitest'
import { computeBudgetUsage, computeBudgetTotals } from './budgets'
import type { AggregableTransaction } from './series'

function expense(categoryId: string | null, amount: number): AggregableTransaction {
  return { date: new Date('2026-07-10T00:00:00Z'), amount, kind: 'DESPESA', categoryId }
}

function income(categoryId: string, amount: number): AggregableTransaction {
  return { date: new Date('2026-07-10T00:00:00Z'), amount, kind: 'RECEITA', categoryId }
}

describe('computeBudgetUsage', () => {
  it('devolve lista vazia sem limites', () => {
    expect(computeBudgetUsage([], [expense('alimentacao', 10_000)])).toEqual([])
  })

  it('calcula gasto, percentual e disponível', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 30_000), expense('alimentacao', 10_000)],
    )

    expect(usage.spent).toBe(40_000)
    expect(usage.usagePct).toBe(40)
    expect(usage.available).toBe(60_000)
    expect(usage.exceeded).toBe(false)
  })

  it('não conta gasto de outra categoria', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('transporte', 30_000), expense(null, 5_000)],
    )

    expect(usage.spent).toBe(0)
  })

  it('não conta receita como gasto', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 30_000), income('alimentacao', 50_000)],
    )

    expect(usage.spent).toBe(30_000)
  })

  it('trava o percentual em 100 e deixa o disponível negativo no estouro', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 130_000)],
    )

    expect(usage.usagePct).toBe(100)
    expect(usage.available).toBe(-30_000)
    expect(usage.exceeded).toBe(true)
  })

  it('ignora limite zero — é categoria sem limite, não categoria estourada', () => {
    const usages = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 0 }],
      [expense('alimentacao', 30_000)],
    )

    expect(usages).toEqual([])
  })

  it('gasto exatamente igual ao limite não conta como estouro', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 100_000)],
    )

    expect(usage.usagePct).toBe(100)
    expect(usage.exceeded).toBe(false)
  })
})

describe('computeBudgetTotals', () => {
  it('devolve estrutura zerada sem limites', () => {
    expect(computeBudgetTotals([])).toEqual({
      limit: 0,
      spent: 0,
      available: 0,
      usagePct: 0,
      exceeded: false,
    })
  })

  it('soma limites e gastos das categorias com limite', () => {
    const usages = computeBudgetUsage(
      [
        { categoryId: 'alimentacao', monthlyAmount: 100_000 },
        { categoryId: 'transporte', monthlyAmount: 50_000 },
      ],
      [expense('alimentacao', 40_000), expense('transporte', 10_000), expense('lazer', 90_000)],
    )

    const totals = computeBudgetTotals(usages)

    // Lazer não tem limite: não entra nem no limite nem no gasto, senão o
    // "Disponível" mentiria.
    expect(totals.limit).toBe(150_000)
    expect(totals.spent).toBe(50_000)
    expect(totals.available).toBe(100_000)
    expect(totals.usagePct).toBe(33)
    expect(totals.exceeded).toBe(false)
  })

  it('acusa estouro no total', () => {
    const usages = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 120_000)],
    )

    const totals = computeBudgetTotals(usages)

    expect(totals.available).toBe(-20_000)
    expect(totals.usagePct).toBe(100)
    expect(totals.exceeded).toBe(true)
  })
})
