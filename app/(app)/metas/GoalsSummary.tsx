import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { GoalsOverview } from '@/lib/finance/goals'

/**
 * Segue o CardsSummary do Sub-projeto 4 — quatro indicadores simples — e não
 * o SummaryCard do Dashboard, que tem detalhamento por instituição.
 */
export function GoalsSummary({
  overview,
  nextAchievementName,
  currency,
}: {
  overview: GoalsOverview
  nextAchievementName: string | null
  currency: Currency
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4.5">
      <Metric label="Total economizado" value={formatMoney(overview.totalSaved, currency)} />
      <Metric label="Metas ativas" value={String(overview.activeCount)} />
      <Metric
        label="Próxima conquista"
        value={nextAchievementName ?? '—'}
        caption={
          overview.nextAchievement ? `${overview.nextAchievement.pct}% concluída` : undefined
        }
      />
      <Metric label="Progresso médio" value={`${overview.averagePct}%`} />
    </div>
  )
}

function Metric({
  label,
  value,
  caption,
}: {
  label: string
  value: string
  caption?: string
}) {
  return (
    <Card>
      <div className="text-[12.5px] font-medium text-ink-soft">{label}</div>
      <div className="mt-2 truncate text-[22px] font-bold tracking-[-0.01em] text-ink-strong tabular-nums">
        {value}
      </div>
      {caption && <div className="mt-1.5 text-[12px] text-ink-soft">{caption}</div>}
    </Card>
  )
}
