import { Card } from '@/components/ui/Card'
import { BarChart } from '@/components/charts/BarChart'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { WeeklyPoint } from '@/lib/finance/series'

export function IncomeVsExpense({ weeks, currency }: { weeks: WeeklyPoint[]; currency: Currency }) {
  return (
    <Card>
      <div className="mb-3.5 flex items-center gap-3.5 text-[12px] text-ink-soft">
        <span className="flex items-center gap-1.5">
          <span className="size-2.25 rounded-xs bg-success" />
          Receitas
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.25 rounded-xs bg-danger" />
          Despesas
        </span>
      </div>

      <BarChart series={weeks} formatValue={(value) => formatMoney(value, currency)} />
    </Card>
  )
}
