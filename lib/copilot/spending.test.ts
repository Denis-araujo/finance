import { describe, it, expect } from 'vitest'
import { spendingInsights } from './spending'
import type { CategoryInsightInput, MonthTotals } from './types'

function categoria(overrides: Partial<CategoryInsightInput> = {}): CategoryInsightInput {
  return {
    categoryName: overrides.categoryName ?? 'Alimentação',
    deltaPct: overrides.deltaPct !== undefined ? overrides.deltaPct : 5,
  }
}

function totais(overrides: Partial<MonthTotals> = {}): MonthTotals {
  return {
    totalIn: overrides.totalIn ?? 1_000_000,
    totalOut: overrides.totalOut ?? 600_000,
  }
}

function byId(
  categories: CategoryInsightInput[],
  monthTotals: MonthTotals | null,
  id: string,
) {
  return spendingInsights(categories, monthTotals, 'BRL').find((i) => i.id === id)
}

describe('spendingInsights', () => {
  it('devolve vazio sem categorias e sem totais', () => {
    expect(spendingInsights([], null, 'BRL')).toEqual([])
  })

  it('aponta a categoria que mais subiu', () => {
    const subiu = byId(
      [
        categoria({ categoryName: 'Lazer', deltaPct: 15 }),
        categoria({ categoryName: 'Transporte', deltaPct: 62 }),
      ],
      null,
      'categoria-subiu',
    )

    expect(subiu?.tone).toBe('atencao')
    expect(subiu?.text).toContain('Transporte')
    expect(subiu?.text).toContain('62%')
  })

  // Borda: só alta relevante vira insight. Sem isso, qualquer oscilação
  // de 1% viraria alerta todo mês.
  it('ignora alta menor que 20%', () => {
    expect(byId([categoria({ deltaPct: 19 })], null, 'categoria-subiu')).toBeUndefined()
  })

  it('alerta a partir de 20%', () => {
    expect(byId([categoria({ deltaPct: 20 })], null, 'categoria-subiu')).toBeDefined()
  })

  it('ignora queda e categoria sem comparação', () => {
    expect(byId([categoria({ deltaPct: -30 })], null, 'categoria-subiu')).toBeUndefined()
    expect(byId([categoria({ deltaPct: null })], null, 'categoria-subiu')).toBeUndefined()
  })

  it('comemora quando entrou mais do que saiu', () => {
    const saldo = byId([], totais({ totalIn: 1_000_000, totalOut: 600_000 }), 'saldo-do-mes')

    expect(saldo?.tone).toBe('positivo')
    expect(saldo?.text).toContain('4.000,00')
  })

  it('alerta quando saiu mais do que entrou', () => {
    const saldo = byId([], totais({ totalIn: 500_000, totalOut: 800_000 }), 'saldo-do-mes')

    expect(saldo?.tone).toBe('atencao')
    expect(saldo?.text).toContain('3.000,00')
  })

  // Empate é vermelho: não sobrou nada.
  it('trata empate como atenção', () => {
    const saldo = byId([], totais({ totalIn: 500_000, totalOut: 500_000 }), 'saldo-do-mes')

    expect(saldo?.tone).toBe('atencao')
    expect(saldo?.text).not.toContain('-')
  })

  it('aparece no dashboard e no norte', () => {
    const [insight] = spendingInsights([], totais(), 'BRL')

    expect(insight.surfaces).toEqual(['dashboard', 'norte'])
  })
})
