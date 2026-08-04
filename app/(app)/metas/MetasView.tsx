'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { Button } from '@/components/ui/Button'
import { Card, CardEyebrow } from '@/components/ui/Card'
import type { Currency } from '@/lib/finance/money'
import type { GoalProgress, GoalsOverview } from '@/lib/finance/goals'
import type { GoalsMonthlyPoint } from '@/lib/finance/goalSeries'
import type { BudgetUsage } from '@/lib/finance/budgets'
import type { GoalRow } from '@/lib/db/goals'
import type { Category } from '@/lib/db/categories'
import type { Insight } from '@/lib/copilot/types'
import { GoalsSummary } from './GoalsSummary'
import { GoalItem } from './GoalItem'
import { GoalsEvolution } from './GoalsEvolution'
import { UpcomingAchievements } from './UpcomingAchievements'
import { CategoryLimits } from './CategoryLimits'
import { EchoRecommendations } from './EchoRecommendations'
import { NewGoalModal } from './NewGoalModal'
import { ContributionModal } from './ContributionModal'
import { BudgetLimitModal } from './BudgetLimitModal'
import { finishGoal } from './actions'

export function MetasView({
  nomeUsuario,
  email,
  currency,
  today,
  goals,
  progressById,
  overview,
  nextAchievementName,
  series,
  topGoals,
  usages,
  categories,
  insights,
}: {
  nomeUsuario: string
  email: string
  currency: Currency
  today: Date
  goals: GoalRow[]
  progressById: Record<string, GoalProgress>
  overview: GoalsOverview
  nextAchievementName: string | null
  series: GoalsMonthlyPoint[]
  topGoals: Array<{ goal: GoalRow; progress: GoalProgress }>
  usages: BudgetUsage[]
  categories: Category[]
  insights: Insight[]
}) {
  const router = useRouter()
  const [newGoalOpen, setNewGoalOpen] = useState(false)
  const [contributionGoal, setContributionGoal] = useState<GoalRow | null>(null)
  const [limitOpen, setLimitOpen] = useState(false)
  const [limitCategoryId, setLimitCategoryId] = useState<string | null>(null)
  const [completingGoalId, setCompletingGoalId] = useState<string | null>(null)
  const [completeError, setCompleteError] = useState<string | null>(null)

  // `metas/actions.ts` não embrulha as chamadas ao Prisma em try/catch — sem
  // o catch aqui, uma falha viraria unhandled rejection no browser, e o
  // `{ ok: false }` de "meta não encontrada" não teria como aparecer na
  // tela. `completingGoalId` também trava o botão da meta durante o
  // pedido, para o clique duplo não disparar duas conclusões.
  async function handleComplete(goalId: string) {
    setCompleteError(null)
    setCompletingGoalId(goalId)
    try {
      const result = await finishGoal(goalId)
      if (!result.ok) {
        setCompleteError(result.error)
        return
      }
      router.refresh()
    } catch {
      setCompleteError('Não foi possível concluir agora. Tente novamente.')
    } finally {
      setCompletingGoalId(null)
    }
  }

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Metas"
        subtitulo="Seu centro de planejamento financeiro"
        nomeUsuario={nomeUsuario}
        email={email}
        acoes={
          <Button variant="secondary" onClick={() => setNewGoalOpen(true)}>
            + Nova meta
          </Button>
        }
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>Resumo geral</CardEyebrow>
        <GoalsSummary
          overview={overview}
          nextAchievementName={nextAchievementName}
          currency={currency}
        />
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Suas metas</CardEyebrow>
        {completeError && (
          <div role="alert" className="text-[12.5px] text-danger">
            {completeError}
          </div>
        )}
        {goals.length === 0 ? (
          <Card>
            <div className="py-8 text-center">
              <div className="text-[15px] font-semibold text-ink">Nenhuma meta ainda</div>
              <div className="mt-1.5 text-[13px] text-ink-soft">
                Crie uma meta para acompanhar quanto já guardou e quando vai chegar lá.
              </div>
              <div className="mt-4 flex justify-center">
                <Button onClick={() => setNewGoalOpen(true)}>Criar meta</Button>
              </div>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-4.5">
            {goals.map((goal) => (
              <GoalItem
                key={goal.id}
                goal={goal}
                progress={progressById[goal.id]}
                currency={currency}
                onContribute={() => setContributionGoal(goal)}
                onComplete={() => void handleComplete(goal.id)}
                completing={completingGoalId === goal.id}
              />
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <section className="flex flex-col gap-3">
          <CardEyebrow>Evolução das metas</CardEyebrow>
          <GoalsEvolution points={series} currency={currency} />
        </section>

        <section className="flex flex-col gap-4">
          {topGoals.length > 0 && (
            <div className="flex flex-col gap-3">
              <CardEyebrow>Próximas conquistas</CardEyebrow>
              <UpcomingAchievements items={topGoals} currency={currency} />
            </div>
          )}

          <div className="flex flex-col gap-3">
            <CardEyebrow>Recomendações</CardEyebrow>
            <EchoRecommendations insights={insights} />
          </div>
        </section>
      </div>

      <section className="flex flex-col gap-3 pb-2.5">
        <CardEyebrow>Orçamento</CardEyebrow>
        <CategoryLimits
          usages={usages}
          categories={categories}
          currency={currency}
          onEdit={(categoryId) => {
            setLimitCategoryId(categoryId)
            setLimitOpen(true)
          }}
          onAdd={() => {
            setLimitCategoryId(null)
            setLimitOpen(true)
          }}
        />
      </section>

      <NewGoalModal
        open={newGoalOpen}
        onClose={() => setNewGoalOpen(false)}
        currency={currency}
      />
      <ContributionModal
        open={contributionGoal !== null}
        onClose={() => setContributionGoal(null)}
        goal={contributionGoal}
        currency={currency}
        today={today}
      />
      <BudgetLimitModal
        // A key força o estado interno a reiniciar quando a categoria muda —
        // sem isso, o select ficaria preso na categoria da abertura anterior.
        key={limitCategoryId ?? 'nova'}
        open={limitOpen}
        onClose={() => setLimitOpen(false)}
        categories={categories}
        initialCategoryId={limitCategoryId}
        currency={currency}
      />
    </div>
  )
}
