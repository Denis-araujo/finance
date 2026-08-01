import type { AggregableTransaction } from './series'

export interface BudgetLimit {
  categoryId: string
  monthlyAmount: number
}

export interface BudgetUsage {
  categoryId: string
  limit: number
  spent: number
  /** 0–100, travado em 100 no estouro — a barra não pode vazar do container. */
  usagePct: number
  /** Negativo quando estourou. */
  available: number
  exceeded: boolean
}

export interface BudgetTotals {
  limit: number
  spent: number
  available: number
  usagePct: number
  exceeded: boolean
}

/**
 * As transações chegam já recortadas pelo mês corrente e por `CONFIRMADA` —
 * os dois recortes acontecem em `findTransactionsInRange`.
 *
 * Limite zero significa categoria **sem** limite: fica de fora da lista, e
 * portanto dos totais. Tratá-la como limite de R$ 0,00 faria toda categoria
 * sem orçamento aparecer estourada.
 */
export function computeBudgetUsage(
  limits: BudgetLimit[],
  transactions: AggregableTransaction[],
): BudgetUsage[] {
  const spentByCategory = new Map<string, number>()
  for (const transaction of transactions) {
    if (transaction.kind !== 'DESPESA') continue
    if (transaction.categoryId === null) continue
    spentByCategory.set(
      transaction.categoryId,
      (spentByCategory.get(transaction.categoryId) ?? 0) + transaction.amount,
    )
  }

  const usages: BudgetUsage[] = []
  for (const limit of limits) {
    if (limit.monthlyAmount <= 0) continue

    const spent = spentByCategory.get(limit.categoryId) ?? 0
    usages.push({
      categoryId: limit.categoryId,
      limit: limit.monthlyAmount,
      spent,
      usagePct: Math.min(100, Math.round((spent / limit.monthlyAmount) * 100)),
      available: limit.monthlyAmount - spent,
      exceeded: spent > limit.monthlyAmount,
    })
  }

  return usages
}

export function computeBudgetTotals(usages: BudgetUsage[]): BudgetTotals {
  let limit = 0
  let spent = 0

  for (const usage of usages) {
    limit += usage.limit
    spent += usage.spent
  }

  return {
    limit,
    spent,
    available: limit - spent,
    usagePct: limit === 0 ? 0 : Math.min(100, Math.round((spent / limit) * 100)),
    exceeded: spent > limit,
  }
}
