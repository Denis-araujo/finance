import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'

export interface PeriodSummaryData {
  income: number
  expenses: number
  savings: number
  expensesDeltaPct: number | null
}

export function PeriodSummary({ summary, currency }: { summary: PeriodSummaryData; currency: Currency }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4.5">
      <Metric label="Receita total" value={formatMoney(summary.income, currency)} />
      <Metric label="Despesas totais" value={formatMoney(summary.expenses, currency)} />
      <Metric
        label="Economia do período"
        value={formatMoney(summary.savings, currency)}
        highlight={summary.savings >= 0 ? 'text-success' : 'text-danger'}
      />
      <Metric
        label="Vs. período anterior"
        value={summary.expensesDeltaPct === null ? '—' : `${summary.expensesDeltaPct > 0 ? '+' : ''}${summary.expensesDeltaPct}%`}
        highlight={
          summary.expensesDeltaPct === null || summary.expensesDeltaPct === 0
            ? undefined
            : summary.expensesDeltaPct > 0
              ? 'text-danger'
              : 'text-success'
        }
      />
    </div>
  )
}

function Metric({
  label,
  value,
  highlight,
}: {
  label: string
  value: string
  highlight?: string
}) {
  return (
    <Card>
      <div className="text-[12.5px] font-medium text-ink-soft">{label}</div>
      <div
        className={`mt-2 text-[22px] font-bold tracking-[-0.01em] tabular-nums ${highlight ?? 'text-ink-strong'}`}
      >
        {value}
      </div>
    </Card>
  )
}
