import Link from 'next/link'
import { Card, CardTitle } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { ReportTransaction } from '@/lib/db/reports'

export function RecentTransactions({
  transactions,
  currency,
}: {
  transactions: ReportTransaction[]
  currency: Currency
}) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Últimas transações</CardTitle>
        <Link href="/transacoes" className="text-[12.5px] font-semibold text-accent">
          Ver todas →
        </Link>
      </div>

      {transactions.length === 0 ? (
        <div className="mt-6 text-center text-[13px] text-ink-soft">Nenhuma transação ainda</div>
      ) : (
        <div className="mt-3.5 flex flex-col">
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
                <div className="truncate text-[13px] font-medium text-ink">
                  {transaction.description}
                </div>
                <div className="mt-0.25 text-[11.5px] text-ink-soft">
                  {[transaction.categoryName ?? 'Sem categoria', transaction.accountName]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              <div
                className={`text-[13px] font-semibold tabular-nums ${
                  transaction.kind === 'RECEITA' ? 'text-success' : 'text-ink'
                }`}
              >
                {`${transaction.kind === 'RECEITA' ? '' : '-'}${formatMoney(transaction.amount, currency)}`}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
