import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Placeholder desabilitado: os insights são do Sub-projeto 6. Mesmo padrão
 * da aba "Regras automáticas", desabilitada durante o Sub-projeto 1 —
 * mantém o layout do design fiel desde já e sinaliza que o espaço tem dono.
 */
export function EchoPanel() {
  return (
    <Card className="opacity-60">
      <div
        role="group"
        aria-label="Echo"
        aria-disabled="true"
        className="flex items-center justify-between gap-2"
      >
        <CardTitle>Echo</CardTitle>
        <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold text-ink-faint">
          em breve
        </span>
      </div>

      <div className="mt-3 text-[13px] text-ink-soft">
        Seu copiloto financeiro vai comentar seus gastos por aqui.
      </div>
    </Card>
  )
}
