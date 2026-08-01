'use client'

import { Card, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { BudgetUsage } from '@/lib/finance/budgets'
import type { Category } from '@/lib/db/categories'

/**
 * O design não desenha orçamento na tela de Metas (ver spec, decisão 9).
 * A linha com barra segue o padrão de CategoryBreakdown e CreditCardItem, em
 * vez de inventar vocabulário visual novo.
 */
export function CategoryLimits({
  usages,
  categories,
  currency,
  onEdit,
  onAdd,
}: {
  usages: BudgetUsage[]
  categories: Category[]
  currency: Currency
  onEdit: (categoryId: string) => void
  onAdd: () => void
}) {
  const byId = new Map(categories.map((category) => [category.id, category]))
  const rows = usages.flatMap((usage) => {
    const category = byId.get(usage.categoryId)
    return category ? [{ usage, category }] : []
  })

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <CardTitle>Limites por categoria</CardTitle>
        <Button variant="ghost" onClick={onAdd}>
          + Definir limite
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="py-6 text-center">
          <div className="text-[14px] font-semibold text-ink">Nenhum limite definido</div>
          <div className="mt-1.5 text-[13px] text-ink-soft">
            Defina um limite mensal para acompanhar quanto ainda dá para gastar.
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3.5">
          {rows.map(({ usage, category }) => (
            <div key={usage.categoryId} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <span aria-hidden>{category.icone}</span>
                  {category.nome}
                  {usage.exceeded && (
                    <span className="rounded-full bg-field px-1.75 py-0.25 text-[10.5px] font-semibold text-danger">
                      estourou
                    </span>
                  )}
                </div>
                <Button
                  variant="ghost"
                  aria-label={`Editar limite de ${category.nome}`}
                  onClick={() => onEdit(usage.categoryId)}
                >
                  Editar
                </Button>
              </div>

              <div className="h-1.5 rounded-sm bg-field">
                <div
                  data-testid={`limit-bar-${usage.categoryId}`}
                  className={`h-full rounded-sm ${usage.exceeded ? 'bg-danger' : 'bg-accent'}`}
                  style={{ width: `${usage.usagePct}%` }}
                />
              </div>

              <div className="text-[11.5px] text-ink-soft tabular-nums">
                {formatMoney(usage.spent, currency)} de {formatMoney(usage.limit, currency)} ·{' '}
                {usage.exceeded
                  ? `${formatMoney(-usage.available, currency)} acima do limite`
                  : `${formatMoney(usage.available, currency)} disponível`}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
