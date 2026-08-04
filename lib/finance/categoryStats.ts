import type { AggregableTransaction } from './series'

export interface CategoryComparison {
  categoryId: string
  amount: number
  previousAmount: number
  deltaPct: number | null
  barPct: number
  previousMarkerPct: number
  needsAttention: boolean
}

export interface CategoryEvolutionRow {
  categoryId: string
  previous: number
  current: number
  deltaPct: number | null
}

/**
 * Limiar da tag "atenção": 30% acima do mês anterior. Número escolhido, não
 * derivado — fica aqui, num lugar só, para ser fácil de ajustar. Exportado
 * como percentual porque lib/copilot/spending.ts reusa o mesmo limiar para
 * o insight "categoria subiu" — antes desta correção existia um segundo
 * número (20%) só para o insight, e uma categoria a +25% ficava marcada
 * como "atenção" no Echo sem ganhar a mesma marcação no CategoryBreakdown.
 */
export const ATTENTION_GROWTH_PCT = 30
const ATTENTION_GROWTH = 1 + ATTENTION_GROWTH_PCT / 100

/**
 * `Transaction.categoryId` é opcional no schema (categoria pode ser
 * removida, deixando a transação órfã com `categoryId: null`). Sem esta
 * chave, essas transações desapareciam silenciosamente das visões por
 * categoria enquanto continuavam somadas em `computeTotals` — o total de
 * despesas e a soma das barras por categoria deixavam de bater. Os
 * componentes que consomem estas listas já têm o fallback
 * `categoryNames[row.categoryId] ?? 'Sem categoria'`, que nunca casa com
 * este valor porque nenhuma categoria real usa esta chave.
 */
export const UNCATEGORIZED = '__uncategorized__'

function expensesByCategory(transactions: AggregableTransaction[]): Map<string, number> {
  const totals = new Map<string, number>()

  for (const transaction of transactions) {
    if (transaction.kind !== 'DESPESA') continue

    const key = transaction.categoryId ?? UNCATEGORIZED
    totals.set(key, (totals.get(key) ?? 0) + transaction.amount)
  }

  return totals
}

/**
 * Variação percentual contra zero é indefinida — devolver 0 ou Infinity
 * mentiria. `null` obriga a interface a decidir o que mostrar (o design
 * mostra "—").
 */
export function deltaPercent(current: number, previous: number): number | null {
  if (previous === 0) return null
  return Math.round(((current - previous) / previous) * 100)
}

export function compareCategories(
  current: AggregableTransaction[],
  previous: AggregableTransaction[],
): CategoryComparison[] {
  const currentTotals = expensesByCategory(current)
  const previousTotals = expensesByCategory(previous)

  // Escala comum aos dois meses: escalar cada barra pelo total do próprio
  // mês tornaria o marcador do mês anterior incomparável com a barra atual,
  // já que os totais dos dois meses diferem (decisão 5 da spec).
  const scale = Math.max(0, ...currentTotals.values(), ...previousTotals.values())
  const toPct = (value: number) => (scale === 0 ? 0 : Math.round((value / scale) * 100))

  return [...currentTotals]
    .map(([categoryId, amount]) => {
      const previousAmount = previousTotals.get(categoryId) ?? 0
      return {
        categoryId,
        amount,
        previousAmount,
        deltaPct: deltaPercent(amount, previousAmount),
        barPct: toPct(amount),
        previousMarkerPct: toPct(previousAmount),
        // A segunda condição é o que impede categoria estreante de nascer
        // em "atenção".
        needsAttention: previousAmount > 0 && amount >= previousAmount * ATTENTION_GROWTH,
      }
    })
    .sort((a, b) => b.amount - a.amount)
}

/**
 * Diferente de `compareCategories`, inclui categorias ausentes do mês
 * corrente: esta é a tabela "Mês passado / Este mês", onde ter parado de
 * gastar numa categoria é justamente a informação útil.
 */
export function computeCategoryEvolution(
  current: AggregableTransaction[],
  previous: AggregableTransaction[],
): CategoryEvolutionRow[] {
  const currentTotals = expensesByCategory(current)
  const previousTotals = expensesByCategory(previous)
  const categoryIds = new Set([...currentTotals.keys(), ...previousTotals.keys()])

  return [...categoryIds]
    .map((categoryId) => {
      const currentAmount = currentTotals.get(categoryId) ?? 0
      const previousAmount = previousTotals.get(categoryId) ?? 0
      return {
        categoryId,
        previous: previousAmount,
        current: currentAmount,
        deltaPct: deltaPercent(currentAmount, previousAmount),
      }
    })
    .sort((a, b) => b.current - a.current)
}
