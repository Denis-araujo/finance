import { describe, it, expect } from 'vitest'
import { goalInsights } from './goals'
import type { GoalInsightInput } from './types'

function goal(overrides: Partial<GoalInsightInput> = {}): GoalInsightInput {
  return {
    goalName: overrides.goalName ?? 'Reserva de emergência',
    pct: overrides.pct ?? 50,
    remaining: overrides.remaining ?? 300_000,
    status: overrides.status ?? 'noRitmo',
  }
}

function byId(goals: GoalInsightInput[], id: string) {
  return goalInsights(goals, 'BRL').find((insight) => insight.id === id)
}

describe('goalInsights', () => {
  it('devolve vazio sem metas', () => {
    expect(goalInsights([], 'BRL')).toEqual([])
  })

  it('avisa da meta atrasada com progresso e faltante', () => {
    const atrasada = byId(
      [goal({ goalName: 'Viagem', status: 'atrasada', pct: 20, remaining: 800_000 })],
      'goal-atrasada',
    )

    expect(atrasada?.tone).toBe('atencao')
    expect(atrasada?.text).toContain('Viagem')
    expect(atrasada?.text).toContain('20%')
    expect(atrasada?.text).toContain('8.000,00')
  })

  // semRitmo é ausência de aportes para calcular ritmo, não atraso —
  // tratá-lo como alerta acusaria toda meta recém-criada.
  it('não trata semRitmo como atraso', () => {
    expect(byId([goal({ status: 'semRitmo' })], 'goal-atrasada')).toBeUndefined()
  })

  it('escolhe a meta mais atrasada quando há mais de uma', () => {
    const atrasada = byId(
      [
        goal({ goalName: 'Carro', status: 'atrasada', pct: 60 }),
        goal({ goalName: 'Viagem', status: 'atrasada', pct: 10 }),
      ],
      'goal-atrasada',
    )

    expect(atrasada?.text).toContain('Viagem')
  })

  it('aponta a meta ativa mais próxima de concluir', () => {
    const proxima = byId(
      [
        goal({ goalName: 'Viagem', pct: 30, remaining: 700_000 }),
        goal({ goalName: 'Notebook', pct: 90, remaining: 50_000 }),
      ],
      'goal-proxima',
    )

    expect(proxima?.tone).toBe('positivo')
    expect(proxima?.text).toContain('Notebook')
    expect(proxima?.text).toContain('90%')
  })

  it('desempata pelo menor faltante, como compareGoalProximity', () => {
    const proxima = byId(
      [
        goal({ goalName: 'Viagem', pct: 80, remaining: 400_000 }),
        goal({ goalName: 'Notebook', pct: 80, remaining: 100_000 }),
      ],
      'goal-proxima',
    )

    expect(proxima?.text).toContain('Notebook')
  })

  it('ignora metas concluídas na próxima conquista', () => {
    const proxima = byId(
      [
        goal({ goalName: 'Antiga', pct: 100, remaining: 0, status: 'concluida' }),
        goal({ goalName: 'Viagem', pct: 30, remaining: 700_000 }),
      ],
      'goal-proxima',
    )

    expect(proxima?.text).toContain('Viagem')
  })

  it('não devolve próxima conquista quando todas estão concluídas', () => {
    expect(
      byId([goal({ pct: 100, remaining: 0, status: 'concluida' })], 'goal-proxima'),
    ).toBeUndefined()
  })

  it('aparece em metas e no norte', () => {
    const [insight] = goalInsights([goal()], 'BRL')

    expect(insight.surfaces).toEqual(['metas', 'norte'])
  })
})
