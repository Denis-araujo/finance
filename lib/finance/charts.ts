/**
 * Geometria pura dos gráficos: entra série, saem coordenadas. Nenhum DOM,
 * nenhum React — é o que permite testar as decisões numéricas sem montar
 * componente, e o que mantém os componentes de gráfico burros.
 */

export interface Point {
  x: number
  y: number
}

export interface BarLayout {
  x: number
  y: number
  width: number
  height: number
}

/** Duas casas bastam para SVG e evitam paths com 17 dígitos. */
function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function linearScale(
  domain: [number, number],
  range: [number, number],
): (value: number) => number {
  const [domainStart, domainEnd] = domain
  const [rangeStart, rangeEnd] = range
  const span = domainEnd - domainStart

  // Domínio degenerado acontece de verdade: mês sem nenhuma despesa deixa a
  // série toda em zero. Sem esta guarda, a divisão devolveria NaN e o path
  // do SVG sairia inválido.
  if (span === 0) return () => rangeStart

  return (value) => rangeStart + ((value - domainStart) / span) * (rangeEnd - rangeStart)
}

/**
 * O eixo y do SVG cresce para baixo, então a imagem vai de `height` (base)
 * a 0 (topo) — o maior valor da série fica no topo.
 *
 * `max` permite escalar duas séries pelo mesmo teto. Sem ele, o gráfico de
 * comparação escalaria cada linha pelo próprio máximo, e as duas ficariam
 * visualmente idênticas mesmo com valores muito diferentes.
 */
export function linePoints(
  values: number[],
  width: number,
  height: number,
  max?: number,
): Point[] {
  if (values.length === 0) return []

  const ceiling = Math.max(...values, max ?? 0)
  const toY = linearScale([0, ceiling], [height, 0])
  // Um único valor não tem espaçamento a distribuir; o ponto fica na
  // esquerda do viewBox em vez de dividir por zero.
  const step = values.length === 1 ? 0 : width / (values.length - 1)

  return values.map((value, index) => ({
    x: round2(index * step),
    y: round2(toY(value)),
  }))
}

/**
 * Fecha o contorno descendo até a linha de base e voltando, para o
 * preenchimento com gradiente do mockup ter uma área fechada.
 */
export function areaPath(points: Point[], baseY: number): string {
  if (points.length === 0) return ''

  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`)
    .join(' ')

  const first = points[0]
  const last = points[points.length - 1]

  return `${line} L${last.x} ${baseY} L${first.x} ${baseY} Z`
}

/**
 * Cada grupo (uma semana) recebe uma fatia da largura e comporta duas
 * barras — receita e despesa — com respiro entre os grupos. Dividir a
 * fatia em três dá exatamente isso.
 */
export function barLayout(
  series: { income: number; expenses: number }[],
  width: number,
  height: number,
): { income: BarLayout; expenses: BarLayout }[] {
  if (series.length === 0) return []

  const max = Math.max(0, ...series.flatMap((entry) => [entry.income, entry.expenses]))
  const toHeight = (value: number) => (max === 0 ? 0 : (value / max) * height)

  const groupWidth = width / series.length
  const barWidth = groupWidth / 3

  return series.map((entry, index) => {
    const groupX = index * groupWidth
    const incomeHeight = round2(toHeight(entry.income))
    const expenseHeight = round2(toHeight(entry.expenses))

    return {
      income: {
        x: round2(groupX + barWidth * 0.5),
        y: round2(height - incomeHeight),
        width: round2(barWidth),
        height: incomeHeight,
      },
      expenses: {
        x: round2(groupX + barWidth * 1.5),
        y: round2(height - expenseHeight),
        width: round2(barWidth),
        height: expenseHeight,
      },
    }
  })
}
