import { startOfMonth } from './period'

export interface GoalInput {
  id: string
  name: string
  targetAmount: number
  currentAmount: number
  /** Ausente quando a meta não tem prazo. */
  deadline: Date | null
  completed: boolean
  createdAt: Date
}

export interface ContributionInput {
  goalId: string
  amount: number
  date: Date
}

export type GoalStatus =
  | 'concluida'
  | 'adiantada'
  | 'noRitmo'
  | 'atrasada'
  | 'semRitmo'
  | 'emAndamento'

export interface GoalProgress {
  goalId: string
  /** 0–100, limitado nas duas pontas. */
  pct: number
  remaining: number
  /** Média mensal dos meses completos anteriores. */
  monthlyPace: number
  /** Primeiro dia do mês previsto; null quando o ritmo é 0. */
  forecast: Date | null
  status: GoalStatus
}

/**
 * Janela do ritmo. Três meses reage a uma mudança de comportamento sem que
 * um mês em branco zere a previsão; seis reagiria devagar demais.
 */
const PACE_MONTHS = 3

/**
 * Início da janela de ritmo usada por `computeGoalProgress` — três meses
 * completos antes do mês corrente. Exportada para que quem busca os aportes
 * (as páginas) não recalcule esse deslocamento por conta própria: fazer a
 * conta duas vezes com nomes parecidos (`PACE_MONTHS` como contagem aqui,
 * outro `PACE_MONTHS` como deslocamento ali) foi exatamente o que deixou
 * `/norte` buscando uma janela um mês mais curta do que o cálculo consome.
 */
export function paceWindowStart(today: Date): Date {
  return addMonths(startOfMonth(today), -PACE_MONTHS)
}

function monthsBetween(from: Date, to: Date): number {
  return (
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth())
  )
}

function addMonths(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1))
}

export function computeGoalProgress(
  goal: GoalInput,
  contributions: ContributionInput[],
  today: Date,
): GoalProgress {
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount)
  const pct =
    goal.targetAmount <= 0
      ? 0
      : Math.min(100, Math.max(0, Math.round((goal.currentAmount / goal.targetAmount) * 100)))

  const currentMonth = startOfMonth(today)
  const windowStart = addMonths(currentMonth, -PACE_MONTHS)

  // O mês corrente fica de fora: no dia 2 ele está quase vazio e puxaria a
  // previsão para longe todo início de mês.
  let total = 0
  for (const contribution of contributions) {
    if (contribution.goalId !== goal.id) continue
    if (contribution.date < windowStart) continue
    if (contribution.date >= currentMonth) continue
    total += contribution.amount
  }

  // Meta nova não divide o que guardou por três meses que não existiram —
  // nasceria "atrasada" sem motivo. Piso de 1 evita divisão por zero no mês
  // em que a meta foi criada.
  const elapsed = monthsBetween(startOfMonth(goal.createdAt), currentMonth)
  const divisor = Math.min(PACE_MONTHS, Math.max(1, elapsed))
  const monthlyPace = Math.round(total / divisor)

  const forecast =
    remaining === 0
      ? currentMonth
      : monthlyPace === 0
        ? null
        : addMonths(currentMonth, Math.ceil(remaining / monthlyPace))

  return {
    goalId: goal.id,
    pct,
    remaining,
    monthlyPace,
    forecast,
    status: computeStatus(goal, remaining, monthlyPace, forecast),
  }
}

function computeStatus(
  goal: GoalInput,
  remaining: number,
  monthlyPace: number,
  forecast: Date | null,
): GoalStatus {
  if (goal.completed || remaining === 0) return 'concluida'
  // Antes de "em andamento": a spec (seção 7) exige que meta sem aporte
  // nenhum apareça como "sem ritmo", inclusive quando também não tem prazo.
  // `forecast === null` nunca dispara sozinho aqui — monthlyPace === 0 e
  // forecast === null sempre andam juntos (ver computeGoalProgress) — mas a
  // checagem é o que permite ao TypeScript estreitar `forecast` de
  // `Date | null` para `Date` na comparação abaixo (:119); não remover.
  if (monthlyPace === 0 || forecast === null) return 'semRitmo'
  if (goal.deadline === null) return 'emAndamento'

  // Comparação por mês, não por dia: uma média de 3 meses não tem precisão
  // de dia, e apresentar "nov/2026" e comparar dias se contradiria.
  const diff = monthsBetween(startOfMonth(goal.deadline), forecast)
  if (diff < 0) return 'adiantada'
  if (diff === 0) return 'noRitmo'
  return 'atrasada'
}

/**
 * Ordena metas por proximidade da conclusão: maior percentual primeiro;
 * empate desempata pelo menor valor faltante. Única fonte da noção de "mais
 * perto de bater a meta" — o tile "Próxima conquista" (computeGoalsOverview)
 * e a lista "Próximas conquistas" (page.tsx) usam este comparador para não
 * divergir entre si num empate de percentual.
 *
 * O parâmetro é estreito de propósito, para que lib/copilot reuse esta
 * ordenação sem montar um GoalProgress inteiro — uma grafia só de "meta
 * mais próxima".
 */
export function compareGoalProximity(
  a: Pick<GoalProgress, 'pct' | 'remaining'>,
  b: Pick<GoalProgress, 'pct' | 'remaining'>,
): number {
  if (a.pct !== b.pct) return b.pct - a.pct
  return a.remaining - b.remaining
}

export interface GoalsOverview {
  totalSaved: number
  activeCount: number
  /** Meta ativa de maior progresso; empate desempata pelo menor faltante. */
  nextAchievement: { goalId: string; pct: number } | null
  /** Média simples dos percentuais das metas ativas, 0–100. */
  averagePct: number
}

export function computeGoalsOverview(
  goals: GoalInput[],
  progresses: GoalProgress[],
): GoalsOverview {
  const byId = new Map(progresses.map((progress) => [progress.goalId, progress]))

  let totalSaved = 0
  let activeCount = 0
  let pctSum = 0
  let nextAchievement: { goalId: string; pct: number } | null = null
  let bestProgress: GoalProgress | null = null

  for (const goal of goals) {
    totalSaved += goal.currentAmount

    const progress = byId.get(goal.id)
    if (!progress || progress.status === 'concluida') continue

    activeCount += 1
    pctSum += progress.pct

    if (bestProgress === null || compareGoalProximity(progress, bestProgress) < 0) {
      nextAchievement = { goalId: goal.id, pct: progress.pct }
      bestProgress = progress
    }
  }

  return {
    totalSaved,
    activeCount,
    nextAchievement,
    averagePct: activeCount === 0 ? 0 : Math.round(pctSum / activeCount),
  }
}
