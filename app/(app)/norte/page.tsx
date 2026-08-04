import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { listCategories } from '@/lib/db/categories'
import { listGoals, listContributions } from '@/lib/db/goals'
import { currentBudgetLimits } from '@/lib/db/budgets'
import { listCreditCards } from '@/lib/db/creditCards'
import { findTransactionsInRange } from '@/lib/db/reports'
import { todayLocal } from '@/lib/utils/todayLocal'
import { startOfMonth, endOfMonth, previousMonth } from '@/lib/finance/period'
import { computeGoalProgress, paceWindowStart } from '@/lib/finance/goals'
import { computeBudgetUsage } from '@/lib/finance/budgets'
import { compareCategories, UNCATEGORIZED } from '@/lib/finance/categoryStats'
import { computeTotals } from '@/lib/finance/transactions'
import { computeCardSummary } from '@/lib/finance/creditCards'
import { computeInsights, insightsForSurface } from '@/lib/copilot/insights'
import { requireProfile } from '../requireProfile'
import { NorteView } from './NorteView'

export default async function NortePage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = todayLocal()
  const currentMonth = startOfMonth(today)
  const previousMonthDate = previousMonth(today)
  const paceStart = paceWindowStart(today)

  const [goals, contributions, limits, categories, cards, transactions, profileRow] =
    await Promise.all([
      listGoals(userId),
      listContributions(userId, paceStart),
      currentBudgetLimits(userId, currentMonth),
      listCategories(userId),
      listCreditCards(userId),
      // Cobre o mês atual e o anterior de uma vez: a comparação de
      // categorias precisa dos dois.
      findTransactionsInRange(userId, previousMonthDate, endOfMonth(today)),
      getProfile(userId),
    ])

  const profile = await requireProfile(userId, profileRow)

  const currentMonthTx = transactions.filter((t) => t.date >= currentMonth)
  const previousMonthTx = transactions.filter((t) => t.date < currentMonth)

  const categoryNames = new Map(categories.map((category) => [category.id, category.nome]))

  const usages = computeBudgetUsage(
    limits.map((limit) => ({ categoryId: limit.categoryId, monthlyAmount: limit.monthlyAmount })),
    currentMonthTx,
  )

  const progresses = goals.map((goal) =>
    computeGoalProgress(
      {
        id: goal.id,
        name: goal.name,
        targetAmount: goal.targetAmount,
        currentAmount: goal.currentAmount,
        deadline: goal.deadline,
        completed: goal.completed,
        createdAt: goal.createdAt,
      },
      contributions,
      today,
    ),
  )
  const goalNames = new Map(goals.map((goal) => [goal.id, goal.name]))

  // A fatura aberta não começa no dia 1: `cycle.from` pode cair no mês
  // anterior (cartão que ainda não fechou este mês). `transactions` cobre
  // mês atual e anterior — `computeCardSummary` filtra pelo ciclo
  // internamente, então passar `currentMonthTx` aqui descartaria compras do
  // fim do mês anterior que já pertencem à fatura aberta. Isso não garante
  // a janela inteira em todo caso: um cartão com fechamento configurado
  // perto do fim do mês pode ter `cycle.from` antes do início do mês
  // anterior, fora do que buscamos aqui (gatilho estreito, não corrigido
  // neste sub-projeto). Mesma fonte que app/(app)/cartoes/page.tsx usa.
  const cardTx = transactions
    .filter((t) => t.creditCardId !== null)
    .map((t) => ({
      creditCardId: t.creditCardId!,
      date: t.date,
      amount: t.amount,
      kind: t.kind,
    }))

  // CardSummary já carrega o ciclo — não precisa chamar currentInvoiceCycle
  // de novo só para pegar o vencimento.
  const cardInputs = cards.map((card) => {
    const summary = computeCardSummary(
      {
        id: card.id,
        name: card.name,
        limit: card.limit,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
      },
      cardTx,
      today,
    )
    return {
      cardName: card.name,
      usagePct: summary.usagePct,
      available: summary.available,
      dueOn: summary.cycle.dueOn,
    }
  })

  const totais = computeTotals(currentMonthTx.map((t) => ({ valor: t.amount, tipo: t.kind })))

  const insights = computeInsights(
    {
      budgets: usages.map((usage) => ({
        categoryName: categoryNames.get(usage.categoryId) ?? 'Sem categoria',
        usagePct: usage.usagePct,
        available: usage.available,
        exceeded: usage.exceeded,
      })),
      cards: cardInputs,
      goals: progresses.map((progress) => ({
        goalName: goalNames.get(progress.goalId) ?? 'Meta',
        pct: progress.pct,
        remaining: progress.remaining,
        status: progress.status,
      })),
      // '__uncategorized__' é uma chave real de compareCategories para
      // transações órfãs (ver categoryStats.ts), não uma categoria — sem
      // este filtro, o fallback 'Sem categoria' nunca casaria com ela e o
      // insight leria "Sem categoria subiu 45%..." como se fosse um nome.
      categories: compareCategories(currentMonthTx, previousMonthTx)
        .filter((comparison) => comparison.categoryId !== UNCATEGORIZED)
        .map((comparison) => ({
          categoryName: categoryNames.get(comparison.categoryId) ?? 'Sem categoria',
          deltaPct: comparison.deltaPct,
        })),
      monthTotals: { totalIn: totais.totalIn, totalOut: totais.totalOut },
      currency: profile.moedaBase,
    },
    today,
  )

  return (
    <NorteView
      insights={insightsForSurface(insights, 'norte')}
      nomeUsuario={profile.nome}
      email={session.user!.email ?? ''}
    />
  )
}
