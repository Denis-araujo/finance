import { Card, CardTitle } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { UpcomingInstallment } from '@/lib/finance/installments'

export function UpcomingInstallments({
  items,
  cardNames,
  currency,
}: {
  items: UpcomingInstallment[]
  cardNames: Record<string, string>
  currency: Currency
}) {
  return (
    <Card>
      <CardTitle>Parcelas futuras</CardTitle>

      {items.length === 0 ? (
        <div className="mt-6 text-center text-[13px] text-ink-soft">Nenhuma compra parcelada</div>
      ) : (
        <div className="mt-3.5 flex flex-col">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2.75 border-b border-line py-2.5 last:border-b-0"
            >
              <span className="size-2 shrink-0 rounded-full bg-accent" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-ink">{item.description}</div>
                <div className="mt-0.25 text-[11.5px] text-ink-soft">
                  {`${cardNames[item.creditCardId] ?? 'Cartão'} · parcela ${item.nextNumber}/${item.totalCount} · restam ${formatMoney(item.remainingAmount, currency)}`}
                </div>
              </div>
              <div className="text-[13px] font-semibold text-ink tabular-nums">
                {formatMoney(item.installmentAmount, currency)}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
