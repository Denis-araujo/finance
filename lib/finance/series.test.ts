import { describe, it, expect } from 'vitest'
import {
  computeMonthlySeries,
  computeWeeklySeries,
  computeDailySeries,
  type AggregableTransaction,
} from './series'

function tx(overrides: Partial<AggregableTransaction> = {}): AggregableTransaction {
  return {
    date: overrides.date ?? new Date('2026-07-10T00:00:00Z'),
    amount: overrides.amount ?? 10_000,
    kind: overrides.kind ?? 'DESPESA',
    categoryId: overrides.categoryId !== undefined ? overrides.categoryId : 'cat-1',
  }
}

const JULHO = new Date('2026-07-01T00:00:00Z')
const JUNHO = new Date('2026-06-01T00:00:00Z')

describe('computeMonthlySeries', () => {
  it('devolve um ponto por mês pedido, mesmo sem transações', () => {
    const serie = computeMonthlySeries([], [JUNHO, JULHO])
    expect(serie).toEqual([
      { month: JUNHO, expenses: 0 },
      { month: JULHO, expenses: 0 },
    ])
  })

  it('soma despesas no mês certo', () => {
    const serie = computeMonthlySeries(
      [
        tx({ date: new Date('2026-06-15T00:00:00Z'), amount: 5_000 }),
        tx({ date: new Date('2026-07-02T00:00:00Z'), amount: 3_000 }),
        tx({ date: new Date('2026-07-20T00:00:00Z'), amount: 2_000 }),
      ],
      [JUNHO, JULHO],
    )

    expect(serie[0].expenses).toBe(5_000)
    expect(serie[1].expenses).toBe(5_000)
  })

  it('ignora receitas', () => {
    const serie = computeMonthlySeries([tx({ kind: 'RECEITA', amount: 900_000 })], [JULHO])
    expect(serie[0].expenses).toBe(0)
  })

  it('ignora transferências', () => {
    const serie = computeMonthlySeries([tx({ kind: 'TRANSFERENCIA', amount: 900_000 })], [JULHO])
    expect(serie[0].expenses).toBe(0)
  })

  it('põe o dia 1 e o último dia no mês correto', () => {
    const serie = computeMonthlySeries(
      [
        tx({ date: new Date('2026-07-01T00:00:00Z'), amount: 1_000 }),
        tx({ date: new Date('2026-07-31T00:00:00Z'), amount: 2_000 }),
      ],
      [JUNHO, JULHO],
    )

    expect(serie[0].expenses).toBe(0)
    expect(serie[1].expenses).toBe(3_000)
  })
})

describe('computeWeeklySeries', () => {
  it('devolve 5 semanas num mês de 31 dias, zeradas quando não há dados', () => {
    const semanas = computeWeeklySeries([], JULHO)
    expect(semanas).toHaveLength(5)
    expect(semanas.map((s) => s.label)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5'])
    expect(semanas.every((s) => s.income === 0 && s.expenses === 0 && s.net === 0)).toBe(true)
  })

  it('devolve 4 semanas em fevereiro de 28 dias', () => {
    const semanas = computeWeeklySeries([], new Date('2026-02-01T00:00:00Z'))
    expect(semanas).toHaveLength(4)
  })

  it('distribui por faixa de dia do mês', () => {
    const semanas = computeWeeklySeries(
      [
        tx({ date: new Date('2026-07-01T00:00:00Z'), amount: 1_000 }),
        tx({ date: new Date('2026-07-07T00:00:00Z'), amount: 2_000 }),
        tx({ date: new Date('2026-07-08T00:00:00Z'), amount: 4_000 }),
        tx({ date: new Date('2026-07-30T00:00:00Z'), amount: 8_000 }),
      ],
      JULHO,
    )

    expect(semanas[0].expenses).toBe(3_000)
    expect(semanas[1].expenses).toBe(4_000)
    expect(semanas[4].expenses).toBe(8_000)
  })

  it('separa receitas de despesas e calcula o líquido', () => {
    const semanas = computeWeeklySeries(
      [
        tx({ date: new Date('2026-07-03T00:00:00Z'), amount: 10_000, kind: 'RECEITA' }),
        tx({ date: new Date('2026-07-04T00:00:00Z'), amount: 4_000, kind: 'DESPESA' }),
      ],
      JULHO,
    )

    expect(semanas[0]).toEqual({ label: 'S1', income: 10_000, expenses: 4_000, net: 6_000 })
  })

  it('ignora transações de outro mês', () => {
    const semanas = computeWeeklySeries(
      [tx({ date: new Date('2026-06-05T00:00:00Z'), amount: 9_000 })],
      JULHO,
    )
    expect(semanas.every((s) => s.expenses === 0)).toBe(true)
  })
})

describe('computeDailySeries', () => {
  it('devolve um ponto por dia, acumulando', () => {
    const { current } = computeDailySeries(
      [
        tx({ date: new Date('2026-07-01T00:00:00Z'), amount: 1_000 }),
        tx({ date: new Date('2026-07-03T00:00:00Z'), amount: 2_000 }),
      ],
      [],
      5,
    )

    expect(current).toEqual([
      { day: 1, cumulative: 1_000 },
      { day: 2, cumulative: 1_000 },
      { day: 3, cumulative: 3_000 },
      { day: 4, cumulative: 3_000 },
      { day: 5, cumulative: 3_000 },
    ])
  })

  it('nunca decresce, mesmo com receitas no meio', () => {
    const { current } = computeDailySeries(
      [
        tx({ date: new Date('2026-07-01T00:00:00Z'), amount: 1_000, kind: 'DESPESA' }),
        tx({ date: new Date('2026-07-02T00:00:00Z'), amount: 90_000, kind: 'RECEITA' }),
      ],
      [],
      3,
    )

    expect(current.map((p) => p.cumulative)).toEqual([1_000, 1_000, 1_000])
  })

  it('trunca a série de comparação quando o mês anterior é mais longo', () => {
    // Março tem 31 dias; a janela é fevereiro, com 28. O gasto do dia 30 não
    // pode entrar, senão a comparação exageraria a diferença no fim do gráfico.
    const { previous } = computeDailySeries(
      [],
      [
        tx({ date: new Date('2026-03-05T00:00:00Z'), amount: 1_000 }),
        tx({ date: new Date('2026-03-30T00:00:00Z'), amount: 50_000 }),
      ],
      28,
    )

    expect(previous).toHaveLength(28)
    expect(previous[27].cumulative).toBe(1_000)
  })

  it('devolve as duas séries com o mesmo comprimento', () => {
    const { current, previous } = computeDailySeries([], [], 30)
    expect(current).toHaveLength(30)
    expect(previous).toHaveLength(30)
  })

  it('devolve listas vazias quando days é 0', () => {
    const { current, previous } = computeDailySeries([], [], 0)
    expect(current).toEqual([])
    expect(previous).toEqual([])
  })
})
