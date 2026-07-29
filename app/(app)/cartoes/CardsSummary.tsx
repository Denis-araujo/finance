import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { daysUntil } from '@/lib/finance/invoice'
import type { CardsOverview } from '@/lib/finance/creditCards'

/**
 * Não reaproveita o SummaryCard do Dashboard: aquele tem detalhamento por
 * instituição e um card grande. Aqui são quatro indicadores simples, mais
 * próximos do PeriodSummary do Relatórios.
 */
export function CardsSummary({
  overview,
  nextDueCardName,
  currency,
  today,
}: {
  overview: CardsOverview
  nextDueCardName: string | null
  currency: Currency
  today: Date
}) {
  const daysLeft = overview.nextDue ? daysUntil(overview.nextDue.dueOn, today) : null

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4.5">
      <Metric label="Total das faturas" value={formatMoney(overview.totalInvoices, currency)} />
      <Metric
        label="Limite disponível total"
        value={formatMoney(overview.totalAvailable, currency)}
        highlight="text-success"
      />
      <Metric
        label="Próximo vencimento"
        value={daysLeft === null ? '—' : `em ${daysLeft} dias`}
        caption={
          overview.nextDue && nextDueCardName
            ? `${nextDueCardName} · vence ${formatDay(overview.nextDue.dueOn)}`
            : undefined
        }
      />
      <Metric
        label="Comprometido em parcelas"
        value={formatMoney(overview.totalCommitted, currency)}
      />
    </div>
  )
}

function formatDay(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(date)
}

function Metric({
  label,
  value,
  caption,
  highlight,
}: {
  label: string
  value: string
  caption?: string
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
      {caption && <div className="mt-1.5 text-[12px] text-ink-soft">{caption}</div>}
    </Card>
  )
}
