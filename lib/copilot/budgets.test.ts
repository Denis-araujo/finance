import { describe, it, expect } from 'vitest'
import { budgetInsights } from './budgets'
import type { BudgetInsightInput } from './types'

function budget(overrides: Partial<BudgetInsightInput> = {}): BudgetInsightInput {
  return {
    categoryName: overrides.categoryName ?? 'Alimentação',
    usagePct: overrides.usagePct ?? 40,
    available: overrides.available ?? 60_000,
    exceeded: overrides.exceeded ?? false,
  }
}

describe('budgetInsights', () => {
  it('devolve vazio sem limites cadastrados', () => {
    expect(budgetInsights([], 'BRL')).toEqual([])
  })

  it('avisa do estouro com o valor que passou', () => {
    const [insight] = budgetInsights(
      [budget({ categoryName: 'Transporte', exceeded: true, usagePct: 100, available: -15_000 })],
      'BRL',
    )

    expect(insight.id).toBe('budget-estourado')
    expect(insight.tone).toBe('atencao')
    expect(insight.text).toContain('Transporte')
    expect(insight.text).toContain('150,00')
  })

  it('escolhe o pior estouro quando há mais de um', () => {
    const [insight] = budgetInsights(
      [
        budget({ categoryName: 'Lazer', exceeded: true, available: -5_000 }),
        budget({ categoryName: 'Transporte', exceeded: true, available: -40_000 }),
      ],
      'BRL',
    )

    expect(insight.text).toContain('Transporte')
  })

  // Borda de baixo do limiar de 80%.
  it('não alerta em 79%', () => {
    const [insight] = budgetInsights([budget({ usagePct: 79 })], 'BRL')

    expect(insight.id).toBe('budget-sob-controle')
    expect(insight.tone).toBe('positivo')
  })

  // Borda de cima do mesmo limiar.
  it('alerta em 80%', () => {
    const [insight] = budgetInsights([budget({ categoryName: 'Mercado', usagePct: 80 })], 'BRL')

    expect(insight.id).toBe('budget-perto-do-teto')
    expect(insight.tone).toBe('atencao')
    expect(insight.text).toContain('Mercado')
    expect(insight.text).toContain('80%')
  })

  // usagePct é travado em 100 no estouro: sem o !exceeded, um limite
  // estourado dispararia também o alerta de "perto do teto".
  it('não conta um limite estourado como perto do teto', () => {
    const [insight] = budgetInsights(
      [budget({ exceeded: true, usagePct: 100, available: -1_000 })],
      'BRL',
    )

    expect(insight.id).toBe('budget-estourado')
    expect(budgetInsights([budget({ exceeded: true, usagePct: 100, available: -1_000 })], 'BRL')).toHaveLength(1)
  })

  it('aparece no dashboard, em metas e no norte', () => {
    const [insight] = budgetInsights([budget()], 'BRL')

    expect(insight.surfaces).toEqual(['dashboard', 'metas', 'norte'])
  })
})
