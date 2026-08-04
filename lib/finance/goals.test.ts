import { describe, it, expect } from 'vitest'
import {
  computeGoalProgress,
  computeGoalsOverview,
  compareGoalProximity,
  paceWindowStart,
  type ContributionInput,
  type GoalInput,
} from './goals'

const TODAY = new Date('2026-07-15T00:00:00Z')

function goal(overrides: Partial<GoalInput> = {}): GoalInput {
  return {
    id: overrides.id ?? 'goal-1',
    name: overrides.name ?? 'Reserva de emergência',
    targetAmount: overrides.targetAmount ?? 100_000,
    currentAmount: overrides.currentAmount ?? 40_000,
    deadline: overrides.deadline ?? null,
    completed: overrides.completed ?? false,
    createdAt: overrides.createdAt ?? new Date('2026-01-10T00:00:00Z'),
  }
}

function contribution(date: string, amount: number, goalId = 'goal-1'): ContributionInput {
  return { goalId, amount, date: new Date(`${date}T00:00:00Z`) }
}

describe('computeGoalProgress — progresso', () => {
  it('calcula percentual e valor faltante', () => {
    const progress = computeGoalProgress(goal(), [], TODAY)

    expect(progress.pct).toBe(40)
    expect(progress.remaining).toBe(60_000)
  })

  it('não divide por zero quando o alvo é zero', () => {
    const progress = computeGoalProgress(goal({ targetAmount: 0, currentAmount: 0 }), [], TODAY)

    expect(progress.pct).toBe(0)
  })

  it('limita o percentual a 100 quando o acumulado passa do alvo', () => {
    const progress = computeGoalProgress(
      goal({ targetAmount: 100_000, currentAmount: 130_000 }),
      [],
      TODAY,
    )

    expect(progress.pct).toBe(100)
    expect(progress.remaining).toBe(0)
  })
})

describe('computeGoalProgress — ritmo', () => {
  it('faz a média dos 3 meses completos anteriores', () => {
    // Para julho, os 3 meses completos anteriores são abril, maio e junho —
    // os três entram na soma. Julho, pela metade, fica de fora.
    const progress = computeGoalProgress(
      goal(),
      [
        contribution('2026-04-20', 30_000),
        contribution('2026-05-10', 30_000),
        contribution('2026-06-10', 60_000),
      ],
      TODAY,
    )

    // (30.000 + 30.000 + 60.000) / 3 meses = 40.000
    expect(progress.monthlyPace).toBe(40_000)
  })

  it('ignora os aportes do mês corrente, que ainda está pela metade', () => {
    const progress = computeGoalProgress(goal(), [contribution('2026-07-02', 90_000)], TODAY)

    expect(progress.monthlyPace).toBe(0)
  })

  it('ignora aportes de outra meta', () => {
    const progress = computeGoalProgress(
      goal(),
      [contribution('2026-06-10', 60_000, 'goal-2')],
      TODAY,
    )

    expect(progress.monthlyPace).toBe(0)
  })

  it('meta criada há um mês divide por 1, não por 3', () => {
    const progress = computeGoalProgress(
      goal({ createdAt: new Date('2026-06-05T00:00:00Z') }),
      [contribution('2026-06-20', 30_000)],
      TODAY,
    )

    expect(progress.monthlyPace).toBe(30_000)
  })

  it('meta criada no próprio mês corrente tem divisor 1 e ritmo zero', () => {
    const progress = computeGoalProgress(
      goal({ createdAt: new Date('2026-07-01T00:00:00Z'), currentAmount: 0 }),
      [contribution('2026-07-10', 50_000)],
      TODAY,
    )

    expect(progress.monthlyPace).toBe(0)
  })
})

describe('computeGoalProgress — previsão', () => {
  it('projeta o mês de conclusão a partir do ritmo', () => {
    // Faltam 60.000 com ritmo de 30.000/mês: 2 meses a partir de julho.
    const progress = computeGoalProgress(
      goal(),
      [contribution('2026-05-10', 30_000), contribution('2026-06-10', 60_000)],
      TODAY,
    )

    expect(progress.forecast).toEqual(new Date('2026-09-01T00:00:00Z'))
  })

  it('arredonda para cima o mês quebrado', () => {
    // Faltam 60.000 com ritmo de 25.000/mês: 2,4 meses viram 3.
    const progress = computeGoalProgress(
      goal(),
      [contribution('2026-04-10', 25_000), contribution('2026-05-10', 25_000), contribution('2026-06-10', 25_000)],
      TODAY,
    )

    expect(progress.monthlyPace).toBe(25_000)
    expect(progress.forecast).toEqual(new Date('2026-10-01T00:00:00Z'))
  })

  it('atravessa a virada de ano', () => {
    const progress = computeGoalProgress(
      goal({ currentAmount: 10_000 }),
      [contribution('2026-06-10', 45_000)],
      TODAY,
    )

    // Faltam 90.000 com ritmo de 15.000/mês: 6 meses a partir de julho.
    expect(progress.forecast).toEqual(new Date('2027-01-01T00:00:00Z'))
  })

  it('não inventa data quando o ritmo é zero', () => {
    const progress = computeGoalProgress(goal(), [], TODAY)

    expect(progress.forecast).toBeNull()
  })

  it('meta já atingida tem previsão no mês corrente', () => {
    const progress = computeGoalProgress(goal({ currentAmount: 100_000 }), [], TODAY)

    expect(progress.forecast).toEqual(new Date('2026-07-01T00:00:00Z'))
  })
})

describe('computeGoalProgress — status', () => {
  it('marca como concluída a meta com a flag ligada', () => {
    expect(computeGoalProgress(goal({ completed: true }), [], TODAY).status).toBe('concluida')
  })

  it('marca como concluída a meta que atingiu o alvo sem a flag', () => {
    expect(computeGoalProgress(goal({ currentAmount: 100_000 }), [], TODAY).status).toBe('concluida')
  })

  it('marca como sem ritmo a meta sem aportes', () => {
    expect(computeGoalProgress(goal(), [], TODAY).status).toBe('semRitmo')
  })

  it('marca como em andamento a meta com ritmo e sem prazo', () => {
    const progress = computeGoalProgress(goal(), [contribution('2026-06-10', 90_000)], TODAY)

    expect(progress.status).toBe('emAndamento')
  })

  it('marca como adiantada quando a previsão vem antes do mês do prazo', () => {
    const progress = computeGoalProgress(
      goal({ deadline: new Date('2026-12-01T00:00:00Z') }),
      [contribution('2026-06-10', 90_000)],
      TODAY,
    )

    // Faltam 60.000 com ritmo de 30.000/mês: previsão em setembro.
    expect(progress.status).toBe('adiantada')
  })

  it('marca como no ritmo quando previsão e prazo caem no mesmo mês', () => {
    const progress = computeGoalProgress(
      goal({ deadline: new Date('2026-09-20T00:00:00Z') }),
      [contribution('2026-06-10', 90_000)],
      TODAY,
    )

    expect(progress.status).toBe('noRitmo')
  })

  it('marca como atrasada quando a previsão passa do prazo', () => {
    const progress = computeGoalProgress(
      goal({ deadline: new Date('2026-08-31T00:00:00Z') }),
      [contribution('2026-06-10', 90_000)],
      TODAY,
    )

    expect(progress.status).toBe('atrasada')
  })
})

describe('computeGoalsOverview', () => {
  const reserva = goal({ id: 'reserva', targetAmount: 100_000, currentAmount: 80_000 })
  const viagem = goal({ id: 'viagem', targetAmount: 100_000, currentAmount: 20_000 })
  const notebook = goal({
    id: 'notebook',
    targetAmount: 50_000,
    currentAmount: 50_000,
    completed: true,
  })

  function progressesOf(goals: GoalInput[]) {
    return goals.map((g) => computeGoalProgress(g, [], TODAY))
  }

  it('devolve estrutura zerada sem metas', () => {
    expect(computeGoalsOverview([], [])).toEqual({
      totalSaved: 0,
      activeCount: 0,
      nextAchievement: null,
      averagePct: 0,
    })
  })

  it('soma o acumulado de todas as metas, inclusive as concluídas', () => {
    const goals = [reserva, viagem, notebook]

    expect(computeGoalsOverview(goals, progressesOf(goals)).totalSaved).toBe(150_000)
  })

  it('conta como ativas só as não concluídas', () => {
    const goals = [reserva, viagem, notebook]

    expect(computeGoalsOverview(goals, progressesOf(goals)).activeCount).toBe(2)
  })

  it('elege como próxima conquista a meta ativa de maior progresso', () => {
    const goals = [reserva, viagem, notebook]

    expect(computeGoalsOverview(goals, progressesOf(goals)).nextAchievement).toEqual({
      goalId: 'reserva',
      pct: 80,
    })
  })

  it('desempata pelo menor valor faltante', () => {
    // Duas metas em 50%: falta menos na de alvo menor.
    const grande = goal({ id: 'grande', targetAmount: 200_000, currentAmount: 100_000 })
    const pequena = goal({ id: 'pequena', targetAmount: 40_000, currentAmount: 20_000 })
    const goals = [grande, pequena]

    expect(computeGoalsOverview(goals, progressesOf(goals)).nextAchievement).toEqual({
      goalId: 'pequena',
      pct: 50,
    })
  })

  it('calcula a média de progresso só entre as ativas', () => {
    const goals = [reserva, viagem, notebook]

    // (80 + 20) / 2 = 50 — os 100% da concluída ficam de fora.
    expect(computeGoalsOverview(goals, progressesOf(goals)).averagePct).toBe(50)
  })

  it('não divide por zero quando todas estão concluídas', () => {
    const goals = [notebook]
    const overview = computeGoalsOverview(goals, progressesOf(goals))

    expect(overview.averagePct).toBe(0)
    expect(overview.nextAchievement).toBeNull()
  })
})

describe('paceWindowStart', () => {
  // Achado #1 da revisão final: `/norte` buscava `lastNMonths(today, 3)[0]`
  // (M-2) enquanto computeGoalProgress consome a partir de M-3. Este teste
  // fixa a fronteira real que o cálculo de ritmo usa, para as duas nunca
  // mais divergirem silenciosamente.
  it('recua três meses a partir do primeiro dia do mês corrente', () => {
    expect(paceWindowStart(new Date('2026-07-15T00:00:00Z'))).toEqual(
      new Date('2026-04-01T00:00:00Z'),
    )
  })

  it('funciona a partir de qualquer dia do mês, não só do dia 1', () => {
    expect(paceWindowStart(new Date('2026-07-31T00:00:00Z'))).toEqual(
      new Date('2026-04-01T00:00:00Z'),
    )
  })

  it('atravessa a virada de ano', () => {
    expect(paceWindowStart(new Date('2026-02-10T00:00:00Z'))).toEqual(
      new Date('2025-11-01T00:00:00Z'),
    )
  })
})

describe('compareGoalProximity', () => {
  // Mesmo empate do achado #3 da revisão final: computeGoalsOverview
  // (tile "Próxima conquista") e o ranking de "Próximas conquistas" em
  // page.tsx tinham dois desempates diferentes para o mesmo pct — o
  // comparador compartilhado precisa concordar com os dois usos.
  it('desempata percentuais iguais pelo menor valor faltante', () => {
    const grande = goal({ id: 'grande', targetAmount: 200_000, currentAmount: 100_000 })
    const pequena = goal({ id: 'pequena', targetAmount: 40_000, currentAmount: 20_000 })
    const goals = [grande, pequena]
    const progresses = goals.map((g) => computeGoalProgress(g, [], TODAY))
    const byId = Object.fromEntries(progresses.map((p) => [p.goalId, p]))

    expect(byId.grande.pct).toBe(byId.pequena.pct)

    const ranked = [...goals].sort((a, b) => compareGoalProximity(byId[a.id], byId[b.id]))
    expect(ranked.map((g) => g.id)).toEqual(['pequena', 'grande'])

    // A mesma ordenação decide "Próxima conquista" em computeGoalsOverview —
    // as duas leituras não podem apontar para metas diferentes.
    expect(computeGoalsOverview(goals, progresses).nextAchievement).toEqual({
      goalId: 'pequena',
      pct: byId.pequena.pct,
    })
  })

  it('ordena por percentual quando não há empate', () => {
    const alta = goal({ id: 'alta', targetAmount: 100_000, currentAmount: 80_000 })
    const baixa = goal({ id: 'baixa', targetAmount: 100_000, currentAmount: 20_000 })
    const progressoAlta = computeGoalProgress(alta, [], TODAY)
    const progressoBaixa = computeGoalProgress(baixa, [], TODAY)

    expect(compareGoalProximity(progressoAlta, progressoBaixa)).toBeLessThan(0)
    expect(compareGoalProximity(progressoBaixa, progressoAlta)).toBeGreaterThan(0)
  })
})
