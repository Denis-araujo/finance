import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from '../requireProfile'
import { listCategories } from '@/lib/db/categories'
import { listGoals, listContributions } from '@/lib/db/goals'
import { currentBudgetLimits } from '@/lib/db/budgets'
import { findTransactionsInRange } from '@/lib/db/reports'
import { todayLocal } from '@/lib/utils/todayLocal'
import { startOfMonth, endOfMonth, lastNMonths } from '@/lib/finance/period'
import {
  computeGoalProgress,
  computeGoalsOverview,
  compareGoalProximity,
  paceWindowStart,
} from '@/lib/finance/goals'
import { computeGoalsSeries } from '@/lib/finance/goalSeries'
import { computeBudgetUsage } from '@/lib/finance/budgets'
import { computeInsights, insightsForSurface } from '@/lib/copilot/insights'
import { MetasView } from './MetasView'

const SERIES_MONTHS = 6
/** Quantas metas aparecem em "Próximas conquistas", como no design. */
const TOP_GOALS = 2

export default async function MetasPage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = todayLocal()
  const currentMonth = startOfMonth(today)
  const seriesStart = lastNMonths(today, SERIES_MONTHS)[0]
  // computeGoalProgress também precisa da janela de ritmo (paceWindowStart,
  // 3 meses). A série de 6 meses já é mais larga hoje e cobre as duas, mas
  // o mínimo explícito entre as duas fronteiras deixa de depender disso
  // continuar verdade por coincidência caso SERIES_MONTHS ou PACE_MONTHS
  // mudem no futuro — sem isso, a mesma divergência silenciosa do achado #1
  // (revisão final do Sub-projeto 6) poderia se repetir aqui.
  const contributionsStart = new Date(
    Math.min(seriesStart.getTime(), paceWindowStart(today).getTime()),
  )

  const [goals, contributions, limits, categories, transactions, profileRow] = await Promise.all([
    listGoals(userId),
    listContributions(userId, contributionsStart),
    currentBudgetLimits(userId, currentMonth),
    listCategories(userId),
    findTransactionsInRange(userId, currentMonth, endOfMonth(today)),
    getProfile(userId),
  ])

  const profile = await requireProfile(userId, profileRow)

  const goalInputs = goals.map((goal) => ({
    id: goal.id,
    name: goal.name,
    targetAmount: goal.targetAmount,
    currentAmount: goal.currentAmount,
    deadline: goal.deadline,
    completed: goal.completed,
    createdAt: goal.createdAt,
  }))

  const progresses = goalInputs.map((goal) => computeGoalProgress(goal, contributions, today))
  const progressById = Object.fromEntries(progresses.map((p) => [p.goalId, p]))
  const overview = computeGoalsOverview(goalInputs, progresses)

  const series = computeGoalsSeries(overview.totalSaved, contributions, today, SERIES_MONTHS)

  const usages = computeBudgetUsage(
    limits.map((limit) => ({ categoryId: limit.categoryId, monthlyAmount: limit.monthlyAmount })),
    transactions,
  )

  const topGoals = goals
    .filter((goal) => progressById[goal.id].status !== 'concluida')
    .sort((a, b) => compareGoalProximity(progressById[a.id], progressById[b.id]))
    .slice(0, TOP_GOALS)
    .map((goal) => ({ goal, progress: progressById[goal.id] }))

  const nextAchievementName = overview.nextAchievement
    ? (goals.find((goal) => goal.id === overview.nextAchievement!.goalId)?.name ?? null)
    : null

  const categoryNames = new Map(categories.map((category) => [category.id, category.nome]))
  const goalNames = new Map(goals.map((goal) => [goal.id, goal.name]))

  const insights = computeInsights(
    {
      budgets: usages.map((usage) => ({
        categoryName: categoryNames.get(usage.categoryId) ?? 'Sem categoria',
        usagePct: usage.usagePct,
        available: usage.available,
        exceeded: usage.exceeded,
      })),
      cards: [],
      goals: progresses.map((progress) => ({
        goalName: goalNames.get(progress.goalId) ?? 'Meta',
        pct: progress.pct,
        remaining: progress.remaining,
        status: progress.status,
      })),
      categories: [],
      monthTotals: null,
      currency: profile.moedaBase,
    },
    today,
  )

  return (
    <MetasView
      nomeUsuario={profile.nome}
      email={session.user!.email ?? ''}
      currency={profile.moedaBase}
      today={today}
      goals={goals}
      progressById={progressById}
      overview={overview}
      nextAchievementName={nextAchievementName}
      series={series}
      topGoals={topGoals}
      usages={usages}
      categories={categories.filter((category) => category.tipo === 'DESPESA')}
      insights={insightsForSurface(insights, 'metas')}
    />
  )
}
