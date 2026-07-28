import { Card, CardTitle } from '@/components/ui/Card'
import { BarChart } from '@/components/charts/BarChart'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { WeeklyPoint } from '@/lib/finance/series'

export function CashFlow({ weeks, currency }: { weeks: WeeklyPoint[]; currency: Currency }) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Fluxo de caixa</CardTitle>
        <div className="flex items-center gap-3.5 text-[12px] text-ink-soft">
          <span className="flex items-center gap-1.5">
            <span className="size-2.25 rounded-xs bg-success" />
            Receitas
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.25 rounded-xs bg-danger" />
            Despesas
          </span>
        </div>
      </div>

      <div className="mt-3.5">
        <BarChart series={weeks} formatValue={(value) => formatMoney(value, currency)} />
      </div>
    </Card>
  )
}
