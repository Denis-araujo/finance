/**
 * Fronteiras de mês, todas em UTC. Datas de transação são gravadas como
 * meia-noite UTC, e getters locais deslocariam o dia em fusos negativos
 * como o do Brasil — exatamente no primeiro e no último dia do mês, que é
 * onde estas funções são usadas. Concentrar as fronteiras aqui evita que
 * esse bug se espalhe pelos módulos de agregação.
 */

export function startOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
}

/**
 * Dia 0 do mês seguinte é o último dia deste mês. O horário vai ao último
 * milissegundo para servir de limite superior inclusivo num `lte` do Prisma.
 */
export function endOfMonth(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 23, 59, 59, 999),
  )
}

export function previousMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1))
}

/**
 * Ordem crescente (mais antigo primeiro) porque é a ordem em que o gráfico
 * de tendência desenha o eixo x.
 */
export function lastNMonths(reference: Date, n: number): Date[] {
  const first = startOfMonth(reference)
  return Array.from(
    { length: n },
    (_, index) =>
      new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - (n - 1 - index), 1)),
  )
}

export function daysInMonth(date: Date): number {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
}

/**
 * O `month: 'short'` do pt-BR devolve "jul." com ponto; o design mostra
 * "jul". `timeZone: 'UTC'` é obrigatório pela mesma razão dos getters.
 */
export function monthLabel(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
    .format(date)
    .replace('.', '')
}
