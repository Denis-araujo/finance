import type { Insight, Tone } from '@/lib/copilot/types'

/**
 * Único lugar do sistema que traduz tom em cor — lib/copilot/ é semântico e
 * não conhece cor, do mesmo jeito que lib/finance/ nunca conheceu.
 */
const TONE_DOT: Record<Tone, string> = {
  atencao: 'bg-danger',
  neutro: 'bg-ink-faint',
  positivo: 'bg-success',
}

export function InsightItem({ insight }: { insight: Insight }) {
  return (
    <li data-tone={insight.tone} className="flex items-start gap-2.5">
      <span
        data-testid="insight-tone"
        aria-hidden="true"
        className={`mt-1.5 size-1.5 shrink-0 rounded-full ${TONE_DOT[insight.tone]}`}
      />
      <span className="text-[13px] leading-relaxed text-ink-soft">{insight.text}</span>
    </li>
  )
}
