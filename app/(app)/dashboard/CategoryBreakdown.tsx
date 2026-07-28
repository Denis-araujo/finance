import { Card, CardTitle } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CategoryComparison } from '@/lib/finance/categoryStats'

interface CategoryBreakdownProps {
  rows: CategoryComparison[]
  categoryNames: Record<string, string>
  categoryColors: Record<string, string>
  currency: Currency
}

function DeltaLabel({ deltaPct }: { deltaPct: number | null }) {
  // Travessão em vez de "0%" ou "∞": não havia mês anterior para comparar,
  // e inventar um número seria mentir.
  if (deltaPct === null) {
    return <span className="text-[11.5px] font-semibold text-ink-faint">—</span>
  }

  const increased = deltaPct > 0
  // Zero é neutro: a categoria não mudou, então não é nem melhora (verde)
  // nem piora (vermelho) — mesmo critério do PeriodSummary.
  const colorClass = deltaPct === 0 ? 'text-ink' : increased ? 'text-danger' : 'text-success'
  // Template string, e não nós JSX adjacentes: "+", "25" e "%" separados
  // viram três text nodes, e uma busca por "+25%" no teste fica frágil.
  return (
    <span className={`text-[11.5px] font-semibold ${colorClass}`}>
      {`${increased ? '+' : ''}${deltaPct}%`}
    </span>
  )
}

export function CategoryBreakdown({
  rows,
  categoryNames,
  categoryColors,
  currency,
}: CategoryBreakdownProps) {
  return (
    <Card>
      <CardTitle>Distribuição por categoria</CardTitle>
      <div className="mt-1 text-[12px] text-ink-soft">vs. mês anterior</div>

      {rows.length === 0 ? (
        <div className="mt-6 text-center text-[13px] text-ink-soft">
          Nenhuma despesa neste mês
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3.5">
          {rows.map((row) => (
            <div key={row.categoryId}>
              <div className="mb-1.5 flex items-center gap-2">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: categoryColors[row.categoryId] ?? 'var(--color-accent)' }}
                />
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">
                  {categoryNames[row.categoryId] ?? 'Sem categoria'}
                </span>

                {row.needsAttention && (
                  <span className="rounded-full bg-field px-1.75 py-0.25 text-[10.5px] font-semibold text-warning">
                    atenção
                  </span>
                )}

                <DeltaLabel deltaPct={row.deltaPct} />

                <span className="w-18.5 shrink-0 text-right text-[12.5px] font-semibold text-ink tabular-nums">
                  {formatMoney(row.amount, currency)}
                </span>
              </div>

              <div className="relative h-2 rounded-sm bg-field">
                <div
                  className="absolute top-0 left-0 h-full rounded-sm transition-[width]"
                  style={{
                    width: `${row.barPct}%`,
                    background: categoryColors[row.categoryId] ?? 'var(--color-accent)',
                  }}
                />
                {/* Marcador do mês anterior, na mesma escala da barra. */}
                <div
                  className="absolute -top-0.5 h-3 w-0.5 bg-ink-strong opacity-50"
                  style={{ left: `${row.previousMarkerPct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
