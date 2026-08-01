import { describe, it, expect } from 'vitest'
import { computeGoalsSeries } from './goalSeries'
import type { ContributionInput } from './goals'

const TODAY = new Date('2026-07-15T00:00:00Z')

function contribution(date: string, amount: number): ContributionInput {
  return { goalId: 'goal-1', amount, date: new Date(`${date}T00:00:00Z`) }
}

describe('computeGoalsSeries', () => {
  it('devolve um ponto por mês, em ordem crescente', () => {
    const series = computeGoalsSeries(0, [], TODAY, 6)

    expect(series).toHaveLength(6)
    expect(series[0].month).toEqual(new Date('2026-02-01T00:00:00Z'))
    expect(series[5].month).toEqual(new Date('2026-07-01T00:00:00Z'))
  })

  it('fecha o último ponto no total de hoje', () => {
    const series = computeGoalsSeries(120_000, [contribution('2026-07-03', 20_000)], TODAY, 6)

    expect(series[5].total).toBe(120_000)
  })

  it('reconstrói os meses anteriores subtraindo os aportes posteriores', () => {
    const series = computeGoalsSeries(
      100_000,
      [contribution('2026-06-10', 30_000), contribution('2026-07-05', 20_000)],
      TODAY,
      6,
    )

    // Julho: 100.000. Junho: 100.000 − 20.000 (aportes de julho) = 80.000.
    // Maio: 80.000 − 30.000 (aportes de junho) = 50.000.
    expect(series[5].total).toBe(100_000)
    expect(series[4].total).toBe(80_000)
    expect(series[3].total).toBe(50_000)
  })

  it('mantém o ponto anterior num mês sem aporte, em vez de zerar', () => {
    const series = computeGoalsSeries(100_000, [contribution('2026-07-05', 20_000)], TODAY, 6)

    expect(series[4].total).toBe(80_000)
    expect(series[3].total).toBe(80_000)
    expect(series[0].total).toBe(80_000)
  })

  it('soma todas as metas: aportes de metas diferentes entram na mesma série', () => {
    const series = computeGoalsSeries(
      100_000,
      [
        { goalId: 'a', amount: 10_000, date: new Date('2026-07-02T00:00:00Z') },
        { goalId: 'b', amount: 15_000, date: new Date('2026-07-03T00:00:00Z') },
      ],
      TODAY,
      6,
    )

    expect(series[4].total).toBe(75_000)
  })

  it('atravessa a virada de ano', () => {
    const series = computeGoalsSeries(50_000, [], new Date('2027-01-20T00:00:00Z'), 6)

    expect(series[0].month).toEqual(new Date('2026-08-01T00:00:00Z'))
    expect(series[5].month).toEqual(new Date('2027-01-01T00:00:00Z'))
  })

  it('ignora aportes fora da janela', () => {
    const series = computeGoalsSeries(100_000, [contribution('2025-12-10', 40_000)], TODAY, 6)

    expect(series[0].total).toBe(100_000)
  })

  it('nunca devolve total negativo', () => {
    // Dado inconsistente (aporte maior que o acumulado atual) não vira
    // gráfico abaixo de zero.
    const series = computeGoalsSeries(10_000, [contribution('2026-07-05', 50_000)], TODAY, 6)

    expect(series[4].total).toBe(0)
  })

  it('devolve série zerada quando não há nada guardado', () => {
    const series = computeGoalsSeries(0, [], TODAY, 6)

    expect(series.every((point) => point.total === 0)).toBe(true)
  })
})
