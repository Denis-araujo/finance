import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Placeholder desabilitado: o orçamento depende do modelo `Budget`, que é do
 * Sub-projeto 5. Mesmo padrão da aba "Regras automáticas", que ficou
 * desabilitada durante o Sub-projeto 1 — mantém o layout do design fiel
 * desde já e sinaliza que o espaço tem dono.
 */
export function BudgetCard() {
  return (
    <Card className="opacity-60">
      <div
        role="group"
        aria-label="Orçamento do mês"
        aria-disabled="true"
        className="flex items-center justify-between gap-2"
      >
        <CardTitle>Orçamento do mês</CardTitle>
        <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold text-ink-faint">
          em breve
        </span>
      </div>

      <div className="mt-3 text-[13px] text-ink-soft">
        Defina um limite mensal para acompanhar quanto ainda dá para gastar.
      </div>
    </Card>
  )
}
