import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { ReportTransaction } from '@/lib/db/reports'

export function TopExpenses({
  transactions,
  currency,
}: {
  transactions: ReportTransaction[]
  currency: Currency
}) {
  if (transactions.length === 0) {
    return (
      <Card>
        <div className="py-6 text-center text-[13px] text-ink-soft">Nenhuma despesa neste mês</div>
      </Card>
    )
  }

  return (
    <Card>
      {transactions.map((transaction) => (
        <div
          key={transaction.id}
          className="flex items-center gap-2.75 border-b border-line py-2.5 last:border-b-0"
        >
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ background: transaction.categoryColor ?? 'var(--color-ink-faint)' }}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-ink">{transaction.description}</div>
            <div className="mt-0.25 text-[11.5px] text-ink-soft">
              {transaction.categoryName ?? 'Sem categoria'} ·{' '}
              {new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(
                transaction.date,
              )}
            </div>
          </div>
          <div className="text-[13px] font-semibold text-ink tabular-nums">
            {formatMoney(transaction.amount, currency)}
          </div>
        </div>
      ))}
    </Card>
  )
}
