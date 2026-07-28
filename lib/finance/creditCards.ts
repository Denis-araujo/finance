import { currentInvoiceCycle, type CreditCardInput, type InvoiceCycle } from './invoice'

export interface CardTransaction {
  creditCardId: string
  date: Date
  amount: number
  kind: 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA'
}

export interface CardSummary {
  cardId: string
  invoiceTotal: number
  usagePct: number
  available: number
  needsAttention: boolean
  cycle: InvoiceCycle
}

export interface CardsOverview {
  totalInvoices: number
  totalAvailable: number
  totalCommitted: number
  nextDue: { cardId: string; dueOn: Date } | null
}

/**
 * Limiar da tag "atenção". Número escolhido, não derivado — fica aqui, num
 * lugar só, para ser fácil de ajustar.
 */
const ATTENTION_USAGE_PCT = 80

export function computeCardSummary(
  card: CreditCardInput,
  transactions: CardTransaction[],
  today: Date,
): CardSummary {
  const cycle = currentInvoiceCycle(card, today)

  let invoiceTotal = 0
  for (const transaction of transactions) {
    if (transaction.creditCardId !== card.id) continue
    if (transaction.date < cycle.from) continue
    if (transaction.date > cycle.closesOn) continue

    // Numa fatura, RECEITA é estorno ou pagamento recebido — reduz o que se
    // deve. TRANSFERENCIA não é gasto de fatura e fica de fora.
    if (transaction.kind === 'DESPESA') invoiceTotal += transaction.amount
    if (transaction.kind === 'RECEITA') invoiceTotal -= transaction.amount
  }

  // Fatura negativa (estorno maior que os gastos) significa não dever nada,
  // então 0% usado — percentual negativo quebraria a barra da interface.
  const rawPct = card.limit === 0 ? 0 : Math.round((invoiceTotal / card.limit) * 100)
  const usagePct = Math.max(0, rawPct)

  return {
    cardId: card.id,
    invoiceTotal,
    usagePct,
    available: card.limit - invoiceTotal,
    needsAttention: usagePct >= ATTENTION_USAGE_PCT,
    cycle,
  }
}

export function computeCardsOverview(
  summaries: CardSummary[],
  committed: number,
): CardsOverview {
  let totalInvoices = 0
  let totalAvailable = 0
  let nextDue: { cardId: string; dueOn: Date } | null = null

  for (const summary of summaries) {
    totalInvoices += summary.invoiceTotal
    totalAvailable += summary.available

    if (nextDue === null || summary.cycle.dueOn < nextDue.dueOn) {
      nextDue = { cardId: summary.cardId, dueOn: summary.cycle.dueOn }
    }
  }

  return { totalInvoices, totalAvailable, totalCommitted: committed, nextDue }
}
