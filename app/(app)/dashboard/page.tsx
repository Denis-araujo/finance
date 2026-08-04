import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from '../requireProfile'
import { listCategories } from '@/lib/db/categories'
import { findTransactionsInRange, findAccountBalances } from '@/lib/db/reports'
import { currentBudgetLimits } from '@/lib/db/budgets'
import { todayLocal } from '@/lib/utils/todayLocal'
import { startOfMonth, endOfMonth, previousMonth } from '@/lib/finance/period'
import { computeNetWorth } from '@/lib/finance/netWorth'
import { computeWeeklySeries } from '@/lib/finance/series'
import { compareCategories, UNCATEGORIZED } from '@/lib/finance/categoryStats'
import { computeBudgetUsage, computeBudgetTotals } from '@/lib/finance/budgets'
import { computeTotals } from '@/lib/finance/transactions'
import { computeInsights, insightsForSurface } from '@/lib/copilot/insights'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { CardEyebrow } from '@/components/ui/Card'
import { SummaryCard } from './SummaryCard'
import { BudgetCard } from './BudgetCard'
import { EchoPanel } from './EchoPanel'
import { CategoryBreakdown } from './CategoryBreakdown'
import { CashFlow } from './CashFlow'
import { RecentTransactions } from './RecentTransactions'

/**
 * Server Component do início ao fim: o Dashboard não tem interação que mude
 * dados, e a geometria dos gráficos é calculada aqui. O único Client
 * Component no caminho é o CabecalhoPagina, que já existia.
 */
export default async function DashboardPage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = todayLocal()
  const currentMonth = startOfMonth(today)
  const previousMonthDate = previousMonth(today)

  // Uma consulta só cobre os dois meses; separar em duas iria ao banco duas
  // vezes para os mesmos dados.
  const [transactions, accounts, categories, profileRow, budgetLimits] = await Promise.all([
    findTransactionsInRange(userId, previousMonthDate, endOfMonth(today)),
    findAccountBalances(userId),
    listCategories(userId),
    getProfile(userId),
    currentBudgetLimits(userId, currentMonth),
  ])

  const profile = await requireProfile(userId, profileRow)

  const currentMonthTx = transactions.filter((t) => t.date >= currentMonth)
  const previousMonthTx = transactions.filter((t) => t.date < currentMonth)

  const netWorth = computeNetWorth(accounts)
  const weeklySeries = computeWeeklySeries(currentMonthTx, currentMonth)
  const categoryComparison = compareCategories(currentMonthTx, previousMonthTx)

  // Só as transações do mês corrente entram no orçamento do mês.
  const budgetUsages = computeBudgetUsage(
    budgetLimits.map((limit) => ({
      categoryId: limit.categoryId,
      monthlyAmount: limit.monthlyAmount,
    })),
    currentMonthTx,
  )
  const budgetTotals = computeBudgetTotals(budgetUsages)

  const categoryNames = Object.fromEntries(categories.map((c) => [c.id, c.nome]))
  const categoryColors = Object.fromEntries(categories.map((c) => [c.id, c.cor]))

  const currency = profile.moedaBase

  // computeTotals recebe { valor, tipo } em português; findTransactionsInRange
  // devolve { amount, kind }. Daí o map.
  const totaisDoMes = computeTotals(
    currentMonthTx.map((t) => ({ valor: t.amount, tipo: t.kind })),
  )

  const insights = computeInsights(
    {
      budgets: budgetUsages.map((usage) => ({
        categoryName: categoryNames[usage.categoryId] ?? 'Sem categoria',
        usagePct: usage.usagePct,
        available: usage.available,
        exceeded: usage.exceeded,
      })),
      cards: [],
      goals: [],
      // '__uncategorized__' é uma chave real de compareCategories para
      // transações órfãs (ver categoryStats.ts), não uma categoria — sem
      // este filtro, o fallback 'Sem categoria' nunca casaria com ela e o
      // insight leria "Sem categoria subiu 45%..." como se fosse um nome.
      categories: categoryComparison
        .filter((comparison) => comparison.categoryId !== UNCATEGORIZED)
        .map((comparison) => ({
          categoryName: categoryNames[comparison.categoryId] ?? 'Sem categoria',
          deltaPct: comparison.deltaPct,
        })),
      monthTotals: { totalIn: totaisDoMes.totalIn, totalOut: totaisDoMes.totalOut },
      currency,
    },
    today,
  )

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Dashboard"
        subtitulo="Sua vida financeira em um lugar só"
        nomeUsuario={profile.nome}
        email={session.user!.email ?? ''}
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>Visão geral</CardEyebrow>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4.5">
          <SummaryCard
            title="Patrimônio total"
            value={netWorth.total}
            currency={currency}
            breakdown={[
              { label: 'Investido', amount: netWorth.invested },
              { label: 'Reserva', amount: netWorth.savings },
            ]}
          />
          <SummaryCard
            title="Saldo disponível"
            value={netWorth.available}
            currency={currency}
            breakdown={netWorth.byInstitution}
          />
        </div>
        <BudgetCard
          totals={budgetTotals}
          currency={currency}
          hasLimits={budgetUsages.length > 0}
        />
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Análise do mês</CardEyebrow>
        <CategoryBreakdown
          rows={categoryComparison}
          categoryNames={categoryNames}
          categoryColors={categoryColors}
          currency={currency}
        />
        <CashFlow weeks={weeklySeries} currency={currency} />
      </section>

      <section className="flex flex-col gap-3 pb-2.5">
        <CardEyebrow>Detalhes do mês</CardEyebrow>
        <RecentTransactions transactions={currentMonthTx.slice(0, 5)} currency={currency} />
        <EchoPanel insights={insightsForSurface(insights, 'dashboard')} />
      </section>
    </div>
  )
}
