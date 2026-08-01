import { Card, CardTitle } from '@/components/ui/Card'
import { AreaChart } from '@/components/charts/AreaChart'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { monthLabel } from '@/lib/finance/period'
import type { GoalsMonthlyPoint } from '@/lib/finance/goalSeries'

export function GoalsEvolution({
  points,
  currency,
}: {
  points: GoalsMonthlyPoint[]
  currency: Currency
}) {
  return (
    <Card>
      <CardTitle>Total acumulado — últimos 6 meses</CardTitle>
      <div className="mt-3.5">
        <AreaChart
          values={points.map((point) => point.total)}
          formatValue={(value) => formatMoney(value, currency)}
          pointLabel={(index) => monthLabel(points[index].month)}
          axisLabels={{
            left: points.length > 0 ? monthLabel(points[0].month) : '',
            right: points.length > 0 ? monthLabel(points[points.length - 1].month) : '',
          }}
          interactive
        />
      </div>
    </Card>
  )
}
