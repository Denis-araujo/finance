import { compareGoalProximity } from '@/lib/finance/goals'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { GoalInsightInput, Insight } from './types'

const SURFACES = ['metas', 'norte'] as const

export function goalInsights(
  goals: GoalInsightInput[],
  currency: Currency,
): Insight[] {
  if (goals.length === 0) return []

  const insights: Insight[] = []

  // Só 'atrasada' alerta. 'semRitmo' significa que ainda não há aportes
  // suficientes para calcular ritmo — meta nova, não meta em apuros.
  const atrasadas = goals.filter((goal) => goal.status === 'atrasada')
  if (atrasadas.length > 0) {
    const pior = [...atrasadas].sort((a, b) => a.pct - b.pct)[0]
    insights.push({
      id: 'goal-atrasada',
      surfaces: [...SURFACES],
      tone: 'atencao',
      text: `${pior.goalName} está atrasada: ${pior.pct}% concluída, faltam ${formatMoney(pior.remaining, currency)}.`,
    })
  }

  const ativas = goals.filter((goal) => goal.status !== 'concluida')
  if (ativas.length > 0) {
    const proxima = [...ativas].sort(compareGoalProximity)[0]
    insights.push({
      id: 'goal-proxima',
      surfaces: [...SURFACES],
      tone: 'positivo',
      text: `${proxima.goalName} é sua meta mais próxima: ${proxima.pct}% concluída, faltam ${formatMoney(proxima.remaining, currency)}.`,
    })
  }

  return insights
}
