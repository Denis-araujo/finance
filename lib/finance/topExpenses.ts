import type { TransactionKind } from './series'

/**
 * Genérico, devolvendo os próprios itens recebidos, para a interface manter
 * descrição, conta e categoria sem um segundo lookup por id.
 */
export function topExpenses<T extends { amount: number; kind: TransactionKind }>(
  transactions: T[],
  n: number,
): T[] {
  // `filter` já devolve um array novo, então o `sort` a seguir não mexe no
  // array do chamador.
  return transactions
    .filter((transaction) => transaction.kind === 'DESPESA')
    .sort((a, b) => b.amount - a.amount)
    .slice(0, n)
}
