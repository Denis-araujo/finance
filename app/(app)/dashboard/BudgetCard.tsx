import Link from 'next/link'
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { BudgetTotals } from '@/lib/finance/budgets'

/**
 * Só entram no total as categorias que têm limite (ver spec, decisão 7):
 * somar o gasto de todas contra um limite parcial faria o "Disponível"
 * mentir.
 */
export function BudgetCard({
  totals,
  currency,
  hasLimits,
}: {
  totals: BudgetTotals
  currency: Currency
  hasLimits: boolean
}) {
  if (!hasLimits) {
    return (
      <Card>
        <div className="text-[12.5px] font-medium text-ink-soft">Orçamento do mês</div>
        <div className="mt-3 text-[13px] text-ink-soft">
          Você ainda não tem limites.{' '}
          <Link href="/metas" className="font-semibold text-accent">
            Definir um limite
          </Link>{' '}
          para acompanhar quanto ainda dá para gastar.
        </div>
      </Card>
    )
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[12.5px] font-medium text-ink-soft">Orçamento do mês</div>
        <div className="text-[12px] text-ink-soft">de {formatMoney(totals.limit, currency)}</div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-6">
        <div>
          <div className="text-[11.5px] text-ink-soft">Gasto</div>
          <div className="text-[22px] font-bold tracking-[-0.01em] text-ink-strong tabular-nums">
            {formatMoney(totals.spent, currency)}
          </div>
        </div>
        <div>
          <div className={`text-[11.5px] ${totals.exceeded ? 'text-danger' : 'text-success'}`}>
            {totals.exceeded ? 'Acima do limite' : 'Disponível'}
          </div>
          <div
            className={`text-[22px] font-bold tracking-[-0.01em] tabular-nums ${totals.exceeded ? 'text-danger' : 'text-success'}`}
          >
            {formatMoney(Math.abs(totals.available), currency)}
          </div>
        </div>
      </div>

      <div className="mt-3.5 h-1.5 overflow-hidden rounded-sm bg-field">
        <div
          data-testid="budget-bar"
          className={`h-full rounded-sm ${totals.exceeded ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${totals.usagePct}%` }}
        />
      </div>

      <div className="mt-1.75 text-[12px] text-ink-soft">
        {totals.usagePct}% usado
        {totals.exceeded
          ? ` · ${formatMoney(-totals.available, currency)} acima do limite`
          : ' — livre até o fim do mês'}
      </div>
    </Card>
  )
}
