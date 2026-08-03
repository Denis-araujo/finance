import { formatMoney, type Currency } from '@/lib/finance/money'
import type { BudgetInsightInput, Insight } from './types'

/** Limiar do alerta de proximidade. Número escolhido, não derivado. */
const NEAR_LIMIT_PCT = 80

const SURFACES = ['dashboard', 'metas', 'norte'] as const

/**
 * Cascata de três desfechos mutuamente exclusivos: estourou, está perto, ou
 * está tudo bem. Sempre produz exatamente um insight quando há limites —
 * o terceiro é o fallback positivo que impede painel vazio.
 */
export function budgetInsights(
  budgets: BudgetInsightInput[],
  currency: Currency,
): Insight[] {
  if (budgets.length === 0) return []

  const exceeded = budgets.filter((budget) => budget.exceeded)
  if (exceeded.length > 0) {
    // available é negativo no estouro; o menor é o pior.
    const worst = [...exceeded].sort((a, b) => a.available - b.available)[0]
    return [
      {
        id: 'budget-estourado',
        surfaces: [...SURFACES],
        tone: 'atencao',
        text: `${worst.categoryName} passou do limite em ${formatMoney(-worst.available, currency)}.`,
      },
    ]
  }

  // O !exceeded é redundante depois do early return acima, mas deixa a
  // regra correta se lida isolada: usagePct trava em 100 no estouro.
  const near = budgets.filter(
    (budget) => budget.usagePct >= NEAR_LIMIT_PCT && !budget.exceeded,
  )
  if (near.length > 0) {
    const worst = [...near].sort((a, b) => b.usagePct - a.usagePct)[0]
    return [
      {
        id: 'budget-perto-do-teto',
        surfaces: [...SURFACES],
        tone: 'atencao',
        text: `${worst.categoryName} já usou ${worst.usagePct}% do limite do mês.`,
      },
    ]
  }

  return [
    {
      id: 'budget-sob-controle',
      surfaces: [...SURFACES],
      tone: 'positivo',
      text: `Nenhum limite do mês passou de ${NEAR_LIMIT_PCT}%.`,
    },
  ]
}
