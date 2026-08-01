import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { monthLabel } from '@/lib/finance/period'
import type { GoalProgress } from '@/lib/finance/goals'
import type { GoalRow } from '@/lib/db/goals'
import { goalColor } from './goalColors'

export function UpcomingAchievements({
  items,
  currency,
}: {
  items: Array<{ goal: GoalRow; progress: GoalProgress }>
  currency: Currency
}) {
  return (
    <div className="flex flex-col gap-3">
      {items.map(({ goal, progress }) => {
        const color = goalColor(goal.id)

        return (
          <Card key={goal.id}>
            <div className="flex items-center justify-between gap-2">
              <div className="truncate text-[13px] font-semibold text-ink">{goal.name}</div>
              <div className="text-[16px] font-bold tracking-[-0.01em]" style={{ color }}>
                {progress.pct}%
              </div>
            </div>

            <div className="mt-2 h-1.5 rounded-sm bg-field">
              <div
                className="h-full rounded-sm"
                style={{ width: `${Math.min(100, progress.pct)}%`, background: color }}
              />
            </div>

            <div className="mt-1.75 text-[11.5px] text-ink-soft">
              faltam {formatMoney(progress.remaining, currency)} · previsão{' '}
              {progress.forecast
                ? `${monthLabel(progress.forecast)}/${progress.forecast.getUTCFullYear()}`
                : '—'}
            </div>
          </Card>
        )
      })}
    </div>
  )
}
