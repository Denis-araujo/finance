import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Placeholder desabilitado: recomendação sobre metas é insight, dono do
 * Sub-projeto 6. Mesmo padrão do EchoPanel (Dashboard) e do
 * EchoInsightsPanel (Cartões) — o layout do design fica fiel desde já.
 */
export function EchoRecommendations() {
  return (
    <Card className="opacity-60">
      <div
        role="group"
        aria-label="Recomendações do Echo"
        aria-disabled="true"
        className="flex items-center justify-between gap-2"
      >
        <CardTitle>Recomendações</CardTitle>
        <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold text-ink-faint">
          em breve
        </span>
      </div>

      <div className="mt-3 text-[13px] text-ink-soft">
        O Echo vai sugerir ajustes de aporte e de limite a partir do seu histórico.
      </div>
    </Card>
  )
}
