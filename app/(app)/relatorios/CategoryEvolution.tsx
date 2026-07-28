import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CategoryEvolutionRow } from '@/lib/finance/categoryStats'

export function CategoryEvolution({
  rows,
  categoryNames,
  categoryColors,
  currency,
}: {
  rows: CategoryEvolutionRow[]
  categoryNames: Record<string, string>
  categoryColors: Record<string, string>
  currency: Currency
}) {
  if (rows.length === 0) {
    return (
      <Card>
        <div className="py-6 text-center text-[13px] text-ink-soft">Sem dados neste período</div>
      </Card>
    )
  }

  return (
    <Card>
      <div className="flex gap-3 border-b border-line pb-2 text-[11px] font-semibold tracking-[0.04em] text-ink-soft uppercase">
        <div className="flex-[1.3]">Categoria</div>
        <div className="w-20 text-right">Mês passado</div>
        <div className="w-20 text-right">Este mês</div>
        <div className="w-12.5 text-right">Var.</div>
      </div>

      {rows.map((row) => (
        <div key={row.categoryId} className="flex items-center gap-3 border-b border-line py-2.25 last:border-b-0">
          <div className="flex min-w-0 flex-[1.3] items-center gap-1.75">
            <span
              className="size-1.75 shrink-0 rounded-full"
              style={{ background: categoryColors[row.categoryId] ?? 'var(--color-accent)' }}
            />
            <span className="truncate text-[12.5px] text-ink">
              {categoryNames[row.categoryId] ?? 'Sem categoria'}
            </span>
          </div>
          <div className="w-20 text-right text-[12px] text-ink-soft tabular-nums">
            {formatMoney(row.previous, currency)}
          </div>
          <div className="w-20 text-right text-[12.5px] font-semibold text-ink tabular-nums">
            {formatMoney(row.current, currency)}
          </div>
          <div
            className={`w-12.5 text-right text-[11.5px] font-semibold ${
              row.deltaPct === null
                ? 'text-ink-faint'
                : row.deltaPct === 0
                  ? 'text-ink'
                  : row.deltaPct > 0
                    ? 'text-danger'
                    : 'text-success'
            }`}
          >
            {row.deltaPct === null ? '—' : `${row.deltaPct > 0 ? '+' : ''}${row.deltaPct}%`}
          </div>
        </div>
      ))}
    </Card>
  )
}
