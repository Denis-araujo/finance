import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { daysUntil } from '@/lib/finance/invoice'
import type { CardSummary } from '@/lib/finance/creditCards'
import type { CreditCardRow } from '@/lib/db/creditCards'

export function CreditCardItem({
  card,
  summary,
  currency,
  today,
}: {
  card: CreditCardRow
  summary: CardSummary
  currency: Currency
  today: Date
}) {
  // A barra é limitada a 100% para não vazar do container, mas o texto ao
  // lado mostra o percentual real — estourar o limite é informação, não
  // algo a esconder.
  const barWidth = Math.min(100, summary.usagePct)
  const daysLeft = daysUntil(summary.cycle.dueOn, today)

  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold tracking-[-0.005em] text-ink-strong">
            {card.name}
          </div>
          <div className="mt-0.25 truncate text-[11px] text-ink-soft">
            Vinculado à conta {card.accountName}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-field px-2.25 py-0.5 text-[11px] font-semibold text-ink-soft">
          vence em {daysLeft} dias
        </span>
      </div>

      <div className="mt-4 text-[24px] font-bold tracking-[-0.01em] text-ink-strong tabular-nums">
        {formatMoney(summary.invoiceTotal, currency)}
      </div>

      <div className="mt-3.5 h-2 rounded-sm bg-field">
        <div
          data-testid="limit-bar"
          className="h-full rounded-sm bg-accent transition-[width]"
          style={{ width: `${barWidth}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-soft">
        <span>
          {summary.usagePct}% do limite · Disponível {formatMoney(summary.available, currency)} de{' '}
          {formatMoney(card.limit, currency)}
        </span>
        {summary.needsAttention && (
          <span className="rounded-full bg-field px-1.75 py-0.25 text-[10.5px] font-semibold text-warning">
            atenção
          </span>
        )}
      </div>

      <div className="mt-4 border-t border-line pt-3.5 text-[12px] text-ink-soft">
        Fecha {formatDay(summary.cycle.closesOn)}
      </div>
    </Card>
  )
}

function formatDay(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(date)
}
