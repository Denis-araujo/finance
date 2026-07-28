import { barLayout } from '@/lib/finance/charts'

const WIDTH = 400
const HEIGHT = 180

interface BarChartProps {
  series: { label: string; income: number; expenses: number }[]
  formatValue: (value: number) => string
}

/**
 * Server Component: não tem estado nem hover. É usado pelo Fluxo de caixa
 * (Dashboard, todo servidor) e por Receita x Despesa (Relatórios).
 */
export function BarChart({ series, formatValue }: BarChartProps) {
  const hasData = series.some((entry) => entry.income !== 0 || entry.expenses !== 0)
  if (!hasData) {
    return (
      <div className="flex h-45 items-center justify-center text-[13px] text-ink-soft">
        Sem dados neste período
      </div>
    )
  }

  const bars = barLayout(series, WIDTH, HEIGHT)

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT + 24}`} width="100%" height={HEIGHT + 24} className="overflow-visible">
      <line x1="0" y1={HEIGHT} x2={WIDTH} y2={HEIGHT} stroke="var(--color-line)" />

      {bars.map((group, index) => (
        <g key={series[index].label}>
          <rect
            x={group.income.x}
            y={group.income.y}
            width={group.income.width}
            height={group.income.height}
            rx="4"
            fill="var(--color-success)"
          >
            <title>{`Receitas ${series[index].label}: ${formatValue(series[index].income)}`}</title>
          </rect>
          <rect
            x={group.expenses.x}
            y={group.expenses.y}
            width={group.expenses.width}
            height={group.expenses.height}
            rx="4"
            fill="var(--color-danger)"
          >
            <title>{`Despesas ${series[index].label}: ${formatValue(series[index].expenses)}`}</title>
          </rect>
          <text
            x={group.income.x + group.income.width}
            y={HEIGHT + 16}
            fontSize="11.5"
            textAnchor="middle"
            fill="var(--color-ink-soft)"
          >
            {series[index].label}
          </text>
        </g>
      ))}
    </svg>
  )
}
