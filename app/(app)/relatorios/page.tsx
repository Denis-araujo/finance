import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { listCategories } from '@/lib/db/categories'
import { findTransactionsInRange } from '@/lib/db/reports'
import { hojeLocal } from '@/lib/utils/hojeLocal'
import {
  startOfMonth,
  endOfMonth,
  previousMonth,
  lastNMonths,
  daysInMonth,
  monthLabel,
} from '@/lib/finance/period'
import { computeMonthlySeries, computeWeeklySeries, computeDailySeries } from '@/lib/finance/series'
import { compareCategories, computeCategoryEvolution } from '@/lib/finance/categoryStats'
import { topExpenses } from '@/lib/finance/topExpenses'
import { computeTotals } from '@/lib/finance/transactions'
import { ReportsView } from './ReportsView'

/** O chip mais largo é 12 meses; a janela carregada precisa cobri-lo. */
const WINDOW_MONTHS = 12

export default async function RelatoriosPage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = hojeLocal()
  const currentMonth = startOfMonth(today)
  const previousMonthDate = previousMonth(today)
  const months = lastNMonths(today, WINDOW_MONTHS)

  const [transactions, categories, profile] = await Promise.all([
    findTransactionsInRange(userId, months[0], endOfMonth(today)),
    listCategories(userId),
    getProfile(userId),
  ])

  const currentMonthTx = transactions.filter((t) => t.date >= currentMonth)
  const previousMonthTx = transactions.filter((t) => t.date >= previousMonthDate && t.date < currentMonth)

  const currentTotals = computeTotals(
    currentMonthTx.map((t) => ({ valor: t.amount, tipo: t.kind })),
  )
  const previousTotals = computeTotals(
    previousMonthTx.map((t) => ({ valor: t.amount, tipo: t.kind })),
  )

  return (
    <ReportsView
      nomeUsuario={profile!.nome}
      email={session.user!.email ?? ''}
      currency={profile!.moedaBase}
      monthLabels={months.map(monthLabel)}
      monthlySeries={computeMonthlySeries(transactions, months)}
      weeklySeries={computeWeeklySeries(currentMonthTx, currentMonth)}
      dailySeries={computeDailySeries(currentMonthTx, previousMonthTx, daysInMonth(today))}
      categoryComparison={compareCategories(currentMonthTx, previousMonthTx)}
      categoryEvolution={computeCategoryEvolution(currentMonthTx, previousMonthTx)}
      topExpenses={topExpenses(currentMonthTx, 5)}
      categoryNames={Object.fromEntries(categories.map((c) => [c.id, c.nome]))}
      categoryColors={Object.fromEntries(categories.map((c) => [c.id, c.cor]))}
      summary={{
        income: currentTotals.totalIn,
        expenses: currentTotals.totalOut,
        savings: currentTotals.net,
        expensesDeltaPct:
          previousTotals.totalOut === 0
            ? null
            : Math.round(
                ((currentTotals.totalOut - previousTotals.totalOut) / previousTotals.totalOut) *
                  100,
              ),
      }}
      monthTitle={new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(currentMonth)}
      daysInMonth={daysInMonth(today)}
    />
  )
}
