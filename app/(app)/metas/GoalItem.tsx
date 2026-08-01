'use client'

import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { monthLabel } from '@/lib/finance/period'
import type { GoalProgress, GoalStatus } from '@/lib/finance/goals'
import type { GoalRow } from '@/lib/db/goals'
import { goalColor } from './goalColors'

const STATUS_LABEL: Record<GoalStatus, string> = {
  concluida: 'concluída',
  adiantada: 'adiantada',
  noRitmo: 'no ritmo',
  atrasada: 'atrasada',
  semRitmo: 'sem ritmo',
  emAndamento: 'em andamento',
}

const STATUS_TONE: Record<GoalStatus, string> = {
  concluida: 'text-success',
  adiantada: 'text-success',
  noRitmo: 'text-ink-soft',
  atrasada: 'text-danger',
  semRitmo: 'text-warning',
  emAndamento: 'text-ink-soft',
}

/** "nov/2026" — mesmo formato do design, sempre em UTC. */
function formatMonth(date: Date): string {
  return `${monthLabel(date)}/${date.getUTCFullYear()}`
}

export function GoalItem({
  goal,
  progress,
  currency,
  onContribute,
  onComplete,
  completing = false,
}: {
  goal: GoalRow
  progress: GoalProgress
  currency: Currency
  onContribute: () => void
  onComplete: () => void
  completing?: boolean
}) {
  const color = goalColor(goal.id)

  return (
    <Card className="relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-0.75" style={{ background: color }} />

      <div className="flex items-center justify-between gap-2">
        <div className="truncate text-[15px] font-bold tracking-[-0.005em] text-ink-strong">
          {goal.name}
        </div>
        <span
          className={`shrink-0 rounded-full bg-field px-2.25 py-0.5 text-[10.5px] font-semibold ${STATUS_TONE[progress.status]}`}
        >
          {STATUS_LABEL[progress.status]}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-5">
        <div>
          <div className="text-[11px] text-ink-soft">Acumulado</div>
          <div className="text-[20px] font-bold tracking-[-0.01em] text-ink-strong tabular-nums">
            {formatMoney(goal.currentAmount, currency)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-ink-soft">Objetivo</div>
          <div className="text-[13px] font-semibold text-ink-soft">
            {formatMoney(goal.targetAmount, currency)}
          </div>
        </div>
      </div>

      <div className="mt-3.5 h-2 rounded-sm bg-field">
        <div
          data-testid="goal-bar"
          className="h-full rounded-sm transition-[width]"
          style={{ width: `${Math.min(100, progress.pct)}%`, background: color }}
        />
      </div>

      <div className="mt-2 text-[12px] text-ink-soft">
        {progress.pct}% concluído · faltam {formatMoney(progress.remaining, currency)}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5 text-[12px] text-ink-soft">
        <span>Previsão: {progress.forecast ? formatMonth(progress.forecast) : '—'}</span>
        <span>Prazo: {goal.deadline ? formatMonth(goal.deadline) : 'sem prazo'}</span>
      </div>

      {!goal.completed && (
        <div className="mt-3.5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onComplete} disabled={completing}>
            {completing ? 'Concluindo…' : 'Marcar como concluída'}
          </Button>
          <Button variant="secondary" onClick={onContribute}>
            Registrar aporte
          </Button>
        </div>
      )}
    </Card>
  )
}
