import { budgetInsights } from './budgets'
import { cardInsights } from './cards'
import { goalInsights } from './goals'
import { spendingInsights } from './spending'
import type { Insight, InsightInput, Surface, Tone } from './types'

/** Atenção primeiro; positivo por último. O Dashboard mostra só o primeiro. */
const TONE_ORDER: Record<Tone, number> = {
  atencao: 0,
  neutro: 1,
  positivo: 2,
}

/**
 * Roda todas as famílias de regra e ordena. A ordem de declaração das
 * regras desempata, então o resultado é determinístico — nada de sort
 * instável decidindo o que aparece no Dashboard.
 */
export function computeInsights(input: InsightInput, today: Date): Insight[] {
  const todos = [
    ...budgetInsights(input.budgets, input.currency),
    ...cardInsights(input.cards, today, input.currency),
    ...goalInsights(input.goals, input.currency),
    ...spendingInsights(input.categories, input.monthTotals, input.currency),
  ]

  return todos
    .map((insight, ordem) => ({ insight, ordem }))
    .sort(
      (a, b) =>
        TONE_ORDER[a.insight.tone] - TONE_ORDER[b.insight.tone] || a.ordem - b.ordem,
    )
    .map(({ insight }) => insight)
}

export function insightsForSurface(insights: Insight[], surface: Surface): Insight[] {
  return insights.filter((insight) => insight.surfaces.includes(surface))
}
