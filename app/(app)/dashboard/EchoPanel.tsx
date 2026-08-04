import { Card, CardTitle } from '@/components/ui/Card'
import { InsightItem } from '@/components/copilot/InsightItem'
import type { Insight } from '@/lib/copilot/types'

export function EchoPanel({ insights }: { insights: Insight[] }) {
  // O design mostra um insight só no Dashboard — insights.slice(0, 1).
  const destaque = insights[0]

  return (
    <Card>
      <CardTitle>Echo</CardTitle>

      {destaque === undefined ? (
        <div className="mt-3 text-[13px] text-ink-soft">
          O Echo ainda não tem dados suficientes para comentar seus gastos.
        </div>
      ) : (
        <ul className="mt-3 flex flex-col gap-2.5">
          <InsightItem insight={destaque} />
        </ul>
      )}
    </Card>
  )
}
