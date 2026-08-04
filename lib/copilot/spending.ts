import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CategoryInsightInput, Insight, MonthTotals } from './types'

/**
 * Alta mínima para virar alerta. Sem um piso, qualquer oscilação de 1%
 * viraria insight todo mês e o painel viraria ruído.
 */
const RELEVANT_RISE_PCT = 20

const SURFACES = ['dashboard', 'norte'] as const

/**
 * Família aditiva: alta de categoria e saldo do mês são fatos independentes
 * que coexistem no mesmo painel, ao contrário da cascata excludente de orçamento.
 */
export function spendingInsights(
  categories: CategoryInsightInput[],
  monthTotals: MonthTotals | null,
  currency: Currency,
): Insight[] {
  const insights: Insight[] = []

  const subiram = categories.filter(
    (categoria) => categoria.deltaPct !== null && categoria.deltaPct >= RELEVANT_RISE_PCT,
  )
  if (subiram.length > 0) {
    const maior = [...subiram].sort((a, b) => (b.deltaPct ?? 0) - (a.deltaPct ?? 0))[0]
    insights.push({
      id: 'categoria-subiu',
      surfaces: [...SURFACES],
      tone: 'atencao',
      text: `${maior.categoryName} subiu ${maior.deltaPct}% em relação ao mês passado.`,
    })
  }

  // Decisão 3 do spec: sem nenhum movimento no mês (nem entrada nem saída),
  // a regra cala em vez de dizer "entrou R$ 0,00 e saiu R$ 0,00" — isso não é
  // um fato, é ruído, e impede o estado vazio honesto de aparecer numa conta
  // nova. Empate com movimento real (ex.: 500k entrou, 500k saiu) continua
  // emitindo — é diferente de não ter movimento nenhum.
  if (monthTotals !== null && (monthTotals.totalIn > 0 || monthTotals.totalOut > 0)) {
    const saldo = monthTotals.totalIn - monthTotals.totalOut
    insights.push(
      saldo > 0
        ? {
            id: 'saldo-do-mes',
            surfaces: [...SURFACES],
            tone: 'positivo',
            text: `Este mês sobrou ${formatMoney(saldo, currency)}.`,
          }
        : {
            id: 'saldo-do-mes',
            surfaces: [...SURFACES],
            tone: 'atencao',
            text: `Este mês saiu ${formatMoney(Math.abs(saldo), currency)} a mais do que entrou.`,
          },
    )
  }

  return insights
}
