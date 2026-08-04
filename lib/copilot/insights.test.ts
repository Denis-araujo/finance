import { describe, it, expect } from 'vitest'
import { computeInsights, insightsForSurface } from './insights'
import type { InsightInput } from './types'

const HOJE = new Date('2026-08-03T00:00:00Z')

function input(overrides: Partial<InsightInput> = {}): InsightInput {
  return {
    budgets: overrides.budgets ?? [],
    cards: overrides.cards ?? [],
    goals: overrides.goals ?? [],
    categories: overrides.categories ?? [],
    monthTotals: overrides.monthTotals !== undefined ? overrides.monthTotals : null,
    currency: overrides.currency ?? 'BRL',
  }
}

describe('computeInsights', () => {
  // Conta nova: nenhuma regra tem dados. É a única situação em que o Echo
  // cala — a tela mostra o estado vazio.
  it('devolve vazio sem dado nenhum', () => {
    expect(computeInsights(input(), HOJE)).toEqual([])
  })

  it('ordena atenção antes de neutro antes de positivo', () => {
    const insights = computeInsights(
      input({
        cards: [
          { cardName: 'Nubank', usagePct: 70, available: 100_000, dueOn: new Date('2026-09-10T00:00:00Z') },
        ],
        budgets: [{ categoryName: 'Mercado', usagePct: 10, available: 90_000, exceeded: false }],
      }),
      HOJE,
    )

    const tons = insights.map((insight) => insight.tone)
    expect(tons).toEqual([...tons].sort((a, b) => {
      const ordem = { atencao: 0, neutro: 1, positivo: 2 }
      return ordem[a] - ordem[b]
    }))
    expect(tons[0]).toBe('atencao')
  })

  it('junta insights de todos os domínios', () => {
    const ids = computeInsights(
      input({
        budgets: [{ categoryName: 'Mercado', usagePct: 10, available: 90_000, exceeded: false }],
        cards: [{ cardName: 'Nubank', usagePct: 10, available: 500_000, dueOn: new Date('2026-09-10T00:00:00Z') }],
        goals: [{ goalName: 'Viagem', pct: 40, remaining: 600_000, status: 'noRitmo' }],
        monthTotals: { totalIn: 1_000_000, totalOut: 400_000 },
      }),
      HOJE,
    ).map((insight) => insight.id)

    expect(ids).toContain('budget-sob-controle')
    expect(ids).toContain('card-limite-folgado')
    expect(ids).toContain('goal-proxima')
    expect(ids).toContain('saldo-do-mes')
  })

  it('não devolve ids repetidos', () => {
    const ids = computeInsights(
      input({
        budgets: [
          { categoryName: 'Mercado', usagePct: 10, available: 90_000, exceeded: false },
          { categoryName: 'Lazer', usagePct: 20, available: 80_000, exceeded: false },
        ],
      }),
      HOJE,
    ).map((insight) => insight.id)

    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('insightsForSurface', () => {
  const todos = computeInsights(
    input({
      budgets: [{ categoryName: 'Mercado', usagePct: 10, available: 90_000, exceeded: false }],
      cards: [{ cardName: 'Nubank', usagePct: 10, available: 500_000, dueOn: new Date('2026-09-10T00:00:00Z') }],
      goals: [{ goalName: 'Viagem', pct: 40, remaining: 600_000, status: 'noRitmo' }],
    }),
    HOJE,
  )

  it('filtra por superfície', () => {
    const cartoes = insightsForSurface(todos, 'cartoes')

    expect(cartoes.length).toBeGreaterThan(0)
    expect(cartoes.every((insight) => insight.surfaces.includes('cartoes'))).toBe(true)
    expect(cartoes.some((insight) => insight.id.startsWith('goal-'))).toBe(false)
  })

  it('norte recebe tudo', () => {
    expect(insightsForSurface(todos, 'norte')).toHaveLength(todos.length)
  })

  it('preserva a ordem por tom', () => {
    const metas = insightsForSurface(todos, 'metas')

    expect(metas).toEqual(todos.filter((insight) => insight.surfaces.includes('metas')))
  })

  it('devolve vazio quando nada serve a superfície', () => {
    expect(insightsForSurface([], 'dashboard')).toEqual([])
  })
})
