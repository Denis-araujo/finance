import { daysInMonth } from './period'

export type TransactionKind = 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA'

/**
 * Subconjunto mínimo de `Transaction` que as agregações consomem — mesmo
 * padrão de `TransacaoFiltravel` em ./transactions, para manter lib/finance/
 * livre de dependência de Prisma.
 */
export interface AggregableTransaction {
  date: Date
  amount: number
  kind: TransactionKind
  categoryId: string | null
}

export interface MonthlyPoint {
  month: Date
  expenses: number
}

export interface WeeklyPoint {
  label: string
  income: number
  expenses: number
  net: number
}

export interface DailyPoint {
  day: number
  cumulative: number
}

function isSameUtcMonth(a: Date, b: Date): boolean {
  return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth()
}

export function computeMonthlySeries(
  transactions: AggregableTransaction[],
  months: Date[],
): MonthlyPoint[] {
  return months.map((month) => {
    let expenses = 0
    for (const transaction of transactions) {
      if (transaction.kind !== 'DESPESA') continue
      if (!isSameUtcMonth(transaction.date, month)) continue
      expenses += transaction.amount
    }
    return { month, expenses }
  })
}

/**
 * Semanas por faixa de dia do mês (1–7, 8–14, 15–21, 22–28, 29–fim), não
 * semana ISO: é determinístico, não depende do dia da semana em que o mês
 * começa, e casa com os rótulos "S1…S4" do mockup. Meses de 28 dias têm 4
 * faixas; os demais têm 5.
 */
function weekIndex(dayOfMonth: number): number {
  if (dayOfMonth <= 7) return 0
  if (dayOfMonth <= 14) return 1
  if (dayOfMonth <= 21) return 2
  if (dayOfMonth <= 28) return 3
  return 4
}

export function computeWeeklySeries(
  transactions: AggregableTransaction[],
  month: Date,
): WeeklyPoint[] {
  const weekCount = daysInMonth(month) > 28 ? 5 : 4
  const buckets = Array.from({ length: weekCount }, () => ({ income: 0, expenses: 0 }))

  for (const transaction of transactions) {
    if (!isSameUtcMonth(transaction.date, month)) continue

    const index = Math.min(weekIndex(transaction.date.getUTCDate()), weekCount - 1)
    if (transaction.kind === 'RECEITA') buckets[index].income += transaction.amount
    if (transaction.kind === 'DESPESA') buckets[index].expenses += transaction.amount
  }

  return buckets.map((bucket, index) => ({
    label: `S${index + 1}`,
    income: bucket.income,
    expenses: bucket.expenses,
    net: bucket.income - bucket.expenses,
  }))
}

/**
 * Acumulado, não gasto bruto por dia: o gráfico existe para responder
 * "estou gastando mais rápido que mês passado?", e duas séries de valor
 * bruto viram ruído. Ver decisão 4 da spec.
 */
function cumulativeExpensesByDay(
  transactions: AggregableTransaction[],
  days: number,
): DailyPoint[] {
  const perDay = new Array<number>(days + 1).fill(0)

  for (const transaction of transactions) {
    if (transaction.kind !== 'DESPESA') continue

    const day = transaction.date.getUTCDate()
    // Dia fora da janela é descartado — acontece quando o mês anterior é
    // mais longo que o corrente, e comparar 31 dias contra 28 exageraria a
    // diferença no fim do gráfico.
    if (day < 1 || day > days) continue

    perDay[day] += transaction.amount
  }

  const points: DailyPoint[] = []
  let running = 0
  for (let day = 1; day <= days; day++) {
    running += perDay[day]
    points.push({ day, cumulative: running })
  }
  return points
}

export function computeDailySeries(
  current: AggregableTransaction[],
  previous: AggregableTransaction[],
  days: number,
): { current: DailyPoint[]; previous: DailyPoint[] } {
  return {
    current: cumulativeExpensesByDay(current, days),
    previous: cumulativeExpensesByDay(previous, days),
  }
}
