import { Card, CardTitle } from '@/components/ui/Card'
import { InsightItem } from '@/components/copilot/InsightItem'
import type { Insight } from '@/lib/copilot/types'

export function EchoInsightsPanel({ insights }: { insights: Insight[] }) {
  return (
    <Card>
      <CardTitle>Echo — insights sobre seus cartões</CardTitle>

      {insights.length === 0 ? (
        <div className="mt-3 text-[13px] text-ink-soft">
          O Echo ainda não tem dados suficientes para comentar seus cartões.
        </div>
      ) : (
        <ul className="mt-3 flex flex-col gap-2.5">
          {insights.map((insight) => (
            <InsightItem key={insight.id} insight={insight} />
          ))}
        </ul>
      )}
    </Card>
  )
}
