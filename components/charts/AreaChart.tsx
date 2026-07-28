'use client'

import { useId, useState } from 'react'
import { linePoints, areaPath } from '@/lib/finance/charts'

const WIDTH = 640
const HEIGHT = 200

interface AreaChartProps {
  values: number[]
  /** Série do mês anterior, desenhada tracejada. Ausente = sem comparação. */
  comparisonValues?: number[]
  formatValue: (value: number) => string
  pointLabel: (index: number) => string
  axisLabels: { left: string; right: string }
  /** Liga guia vertical e tooltip no hover. */
  interactive?: boolean
}

export function AreaChart({
  values,
  comparisonValues,
  formatValue,
  pointLabel,
  axisLabels,
  interactive = false,
}: AreaChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  // /relatorios renderiza dois AreaChart na mesma página (tendência + dia a
  // dia); um id fixo colidiria — dois elementos com o mesmo id é HTML
  // inválido, mesmo passando despercebido quando os gradientes são iguais.
  const gradientId = useId()

  // Série toda em zero não é "um gráfico rasteiro", é ausência de dado —
  // desenhar a linha na base sugeriria que houve movimento de valor zero.
  // A série de comparação também conta: com o toggle "comparar com mês
  // anterior" ligado, um mês corrente ainda zerado (ex.: dia 2) não pode
  // esconder os dados reais do mês anterior atrás do estado vazio.
  const hasData =
    values.some((value) => value !== 0) || (comparisonValues?.some((value) => value !== 0) ?? false)
  if (!hasData) {
    return (
      <div className="flex h-50 items-center justify-center text-[13px] text-ink-soft">
        Sem dados neste período
      </div>
    )
  }

  // As duas séries dividem o mesmo teto, senão a comparação não diria nada:
  // cada linha seria escalada pelo próprio máximo e as duas sairiam com o
  // mesmo desenho, independentemente dos valores.
  const ceiling = Math.max(...values, ...(comparisonValues ?? []))
  const points = linePoints(values, WIDTH, HEIGHT, ceiling)
  const comparisonPoints = comparisonValues
    ? linePoints(comparisonValues, WIDTH, HEIGHT, ceiling)
    : null

  const hovered = hoverIndex !== null ? points[hoverIndex] : null

  return (
    <div>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" height={HEIGHT} className="overflow-visible">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        <line x1="0" y1={HEIGHT / 3} x2={WIDTH} y2={HEIGHT / 3} stroke="var(--color-line)" strokeDasharray="3 3" />
        <line x1="0" y1={(HEIGHT / 3) * 2} x2={WIDTH} y2={(HEIGHT / 3) * 2} stroke="var(--color-line)" strokeDasharray="3 3" />
        <line x1="0" y1={HEIGHT} x2={WIDTH} y2={HEIGHT} stroke="var(--color-line)" />

        {comparisonPoints && (
          <polyline
            points={comparisonPoints.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke="var(--color-ink-faint)"
            strokeWidth="1.75"
            strokeDasharray="4 4"
            strokeLinecap="round"
          />
        )}

        <path d={areaPath(points, HEIGHT)} fill={`url(#${gradientId})`} />
        <polyline
          points={points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {interactive &&
          points.map((point, index) => (
            <circle
              key={index}
              data-hover-target=""
              cx={point.x}
              cy={point.y}
              r="12"
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHoverIndex(index)}
              onMouseLeave={() => setHoverIndex(null)}
            />
          ))}

        {hovered && (
          <>
            <line x1={hovered.x} y1="0" x2={hovered.x} y2={HEIGHT} stroke="var(--color-line)" />
            <circle cx={hovered.x} cy={hovered.y} r="4.5" fill="var(--color-accent)" stroke="var(--color-surface)" strokeWidth="2" />
          </>
        )}
      </svg>

      {hovered && hoverIndex !== null && (
        <div className="mt-2 flex justify-center gap-2 text-[12px]">
          <span className="text-ink-soft">{pointLabel(hoverIndex)}</span>
          <span className="font-semibold text-ink">{formatValue(values[hoverIndex])}</span>
        </div>
      )}

      <div className="mt-1 flex justify-between text-[11px] text-ink-soft">
        <span>{axisLabels.left}</span>
        <span>{axisLabels.right}</span>
      </div>
    </div>
  )
}
