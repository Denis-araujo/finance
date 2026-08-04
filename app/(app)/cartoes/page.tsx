import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from '../requireProfile'
import { listAccounts } from '@/lib/db/accounts'
import { listCreditCards } from '@/lib/db/creditCards'
import { listInstallments } from '@/lib/db/installments'
import { findTransactionsInRange } from '@/lib/db/reports'
import { todayLocal } from '@/lib/utils/todayLocal'
import { currentInvoiceCycle } from '@/lib/finance/invoice'
import { computeCardSummary, computeCardsOverview, type CardSummary } from '@/lib/finance/creditCards'
import { upcomingInstallments, committedAmount } from '@/lib/finance/installments'
import { computeInsights, insightsForSurface } from '@/lib/copilot/insights'
import { CardsView } from './CardsView'

export default async function CartoesPage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = todayLocal()

  const [cards, installmentRows, accounts, profileRow] = await Promise.all([
    listCreditCards(userId),
    listInstallments(userId),
    listAccounts(userId),
    getProfile(userId),
  ])

  const profile = await requireProfile(userId, profileRow)

  // Uma consulta só cobre todas as janelas: a mais antiga entre os ciclos
  // abertos até hoje. Consultar por cartão iria ao banco N vezes.
  const cycles = cards.map((card) =>
    currentInvoiceCycle(
      { id: card.id, name: card.name, limit: card.limit, closingDay: card.closingDay, dueDay: card.dueDay },
      today,
    ),
  )
  const earliest = cycles.reduce<Date | null>(
    (min, cycle) => (min === null || cycle.from < min ? cycle.from : min),
    null,
  )
  const latest = cycles.reduce<Date | null>(
    (max, cycle) => (max === null || cycle.closesOn > max ? cycle.closesOn : max),
    null,
  )

  const transactions =
    earliest && latest ? await findTransactionsInRange(userId, earliest, latest) : []

  // Só transações de cartão interessam aqui; as de conta corrente vieram na
  // mesma janela mas não compõem fatura nenhuma.
  const cardTransactions = transactions
    .filter((transaction) => transaction.creditCardId !== null)
    .map((transaction) => ({
      creditCardId: transaction.creditCardId!,
      date: transaction.date,
      amount: transaction.amount,
      kind: transaction.kind,
    }))

  const summaries: Record<string, CardSummary> = {}
  for (const card of cards) {
    summaries[card.id] = computeCardSummary(
      { id: card.id, name: card.name, limit: card.limit, closingDay: card.closingDay, dueDay: card.dueDay },
      cardTransactions,
      today,
    )
  }

  const committed = committedAmount(installmentRows)
  const overview = computeCardsOverview(Object.values(summaries), committed)

  const cardNames = Object.fromEntries(cards.map((card) => [card.id, card.name]))

  const insights = computeInsights(
    {
      budgets: [],
      cards: cards.map((card) => ({
        cardName: card.name,
        usagePct: summaries[card.id].usagePct,
        available: summaries[card.id].available,
        dueOn: summaries[card.id].cycle.dueOn,
      })),
      goals: [],
      categories: [],
      monthTotals: null,
      currency: profile.moedaBase,
    },
    today,
  )

  return (
    <CardsView
      nomeUsuario={profile.nome}
      email={session.user!.email ?? ''}
      currency={profile.moedaBase}
      today={today}
      cards={cards}
      summaries={summaries}
      overview={overview}
      nextDueCardName={overview.nextDue ? (cardNames[overview.nextDue.cardId] ?? null) : null}
      installments={upcomingInstallments(installmentRows)}
      cardNames={cardNames}
      accounts={accounts}
      insights={insightsForSurface(insights, 'cartoes')}
    />
  )
}
