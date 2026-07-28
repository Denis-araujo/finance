import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CategoryComparison } from '@/lib/finance/categoryStats'

/**
 * Versão simples da distribuição por categoria: sem marcador do mês anterior
 * e sem tag de atenção. O Relatórios já tem a tabela de evolução ao lado
 * para a comparação, então repetir os dois aqui seria ruído.
 */
export function CategorySpending({
  rows,
  categoryNames,
  categoryColors,
  currency,
}: {
  rows: CategoryComparison[]
  categoryNames: Record<string, string>
  categoryColors: Record<string, string>
  currency: Currency
}) {
  if (rows.length === 0) {
    return (
      <Card>
        <div className="py-6 text-center text-[13px] text-ink-soft">Nenhuma despesa neste mês</div>
      </Card>
    )
  }

  // `row.barPct` vem de compareCategories escalado pelo maior valor entre
  // este mês E o anterior (decisão 5 da spec) — necessário para o marcador
  // do mês anterior do Dashboard, mas este componente não desenha marcador.
  // Sem escala própria, um mês anterior com uma categoria muito maior faria
  // toda barra daqui nascer minúscula, sem nada na tela que explique por quê.
  // `rows` já vem ordenado por `amount` decrescente, então `rows[0]` é o
  // maior valor deste mês; o `|| 1` é defensivo (o early return acima já
  // garante `rows.length > 0`, então `rows[0]` sempre existe aqui).
  const maxAmount = rows[0]?.amount || 1

  return (
    <Card>
      <div className="flex flex-col gap-3.5">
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
              <span className="text-[12.5px] font-semibold text-ink tabular-nums">
                {formatMoney(row.amount, currency)}
              </span>
            </div>
            <div className="h-2 rounded-sm bg-field">
              <div
                className="h-full rounded-sm"
                style={{
                  width: `${(row.amount / maxAmount) * 100}%`,
                  background: categoryColors[row.categoryId] ?? 'var(--color-accent)',
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}
