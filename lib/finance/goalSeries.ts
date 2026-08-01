import { lastNMonths, startOfMonth } from './period'
import type { ContributionInput } from './goals'

/**
 * Nome próprio porque `MonthlyPoint` já existe em ./series com outra forma
 * (`{ month, expenses }`) — dois tipos homônimos e diferentes no mesmo
 * diretório confundiriam na importação.
 */
export interface GoalsMonthlyPoint {
  month: Date
  total: number
}

/**
 * Reconstrói a série para trás a partir do total de hoje, que é a verdade
 * conhecida (soma dos `valorAtual`). Somar o ledger desde o começo daria o
 * mesmo resultado, mas exigiria carregar todos os aportes de sempre para
 * desenhar seis pontos.
 */
export function computeGoalsSeries(
  currentTotal: number,
  contributions: ContributionInput[],
  today: Date,
  months: number,
): GoalsMonthlyPoint[] {
  const monthStarts = lastNMonths(today, months)

  // Quanto entrou em cada mês da janela, indexado pelo timestamp do primeiro
  // dia do mês.
  const byMonth = new Map<number, number>()
  for (const contribution of contributions) {
    const key = startOfMonth(contribution.date).getTime()
    byMonth.set(key, (byMonth.get(key) ?? 0) + contribution.amount)
  }

  const points: GoalsMonthlyPoint[] = new Array(monthStarts.length)
  let running = currentTotal

  for (let index = monthStarts.length - 1; index >= 0; index -= 1) {
    points[index] = { month: monthStarts[index], total: Math.max(0, running) }
    // O ponto do mês anterior é este total menos o que entrou neste mês.
    running -= byMonth.get(monthStarts[index].getTime()) ?? 0
  }

  return points
}
