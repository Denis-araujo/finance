import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'

interface SummaryCardProps {
  title: string
  value: number
  currency: Currency
  breakdown: { label: string; amount: number }[]
}

/**
 * Um componente para os dois cards do topo — "Patrimônio total" e "Saldo
 * disponível" — porque o design os desenha com a mesma estrutura: rótulo,
 * número grande e um detalhamento em linha.
 */
export function SummaryCard({ title, value, currency, breakdown }: SummaryCardProps) {
  return (
    <Card>
      <div className="text-[13.5px] font-medium text-ink-soft">{title}</div>

      <div className="mt-3 text-[clamp(26px,3.1vw,34px)] font-bold tracking-[-0.025em] text-ink-strong tabular-nums">
        {formatMoney(value, currency)}
      </div>

      {breakdown.length > 0 ? (
        <div className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1.5">
          {breakdown.map((item) => (
            <div key={item.label} className="text-[12.5px] text-ink-soft">
              {item.label}{' '}
              <span className="font-semibold text-ink">{formatMoney(item.amount, currency)}</span>
            </div>
          ))}
        </div>
      ) : (
        value === 0 && (
          <div className="mt-3.5 text-[12.5px] text-ink-soft">
            Cadastre uma conta para ver seu patrimônio
          </div>
        )
      )}
    </Card>
  )
}
