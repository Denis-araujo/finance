/**
 * "Hoje" no calendário local do usuário, normalizado para meia-noite UTC —
 * o formato que lib/finance/transactions.ts espera (groupByDate, isSameMonth
 * usam getters UTC). `new Date().toISOString().slice(0,10)` trunca pro dia
 * UTC, não o local: em fusos negativos como o do Brasil, isso adianta "hoje"
 * em algumas horas todo fim de tarde/noite. Subtrair o offset do fuso antes
 * de truncar corrige isso — o resultado, ao formatar em UTC, mostra o
 * calendário local.
 */
export function todayLocal(): Date {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return new Date(local.toISOString().slice(0, 10))
}
