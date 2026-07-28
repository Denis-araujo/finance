/**
 * Fonte única da regra do ciclo de fatura. O valor da fatura, o "próximo
 * vencimento" do resumo e a janela de datas da consulta ao banco derivam
 * todos daqui — se a regra fosse reimplementada em cada um, divergiriam na
 * virada do mês. Mesma razão de `period.ts` no Sub-projeto 3.
 */

export interface CreditCardInput {
  id: string
  name: string
  limit: number
  closingDay: number
  dueDay: number
}

export interface InvoiceCycle {
  /** Primeiro dia da janela da fatura aberta (UTC). */
  from: Date
  /** Dia de fechamento desta fatura (UTC), inclusive na janela. */
  closesOn: Date
  /** Vencimento correspondente (UTC). */
  dueOn: Date
}

const ONE_DAY_MS = 86_400_000

/**
 * Um dia dentro de um mês, limitado ao último dia real: dia 31 em fevereiro
 * vira 28 (ou 29 em ano bissexto). `Date.UTC(ano, mes + 1, 0)` já devolve o
 * último dia do mês pedido, então é ele quem define o teto.
 *
 * `monthIndex` fora de 0–11 é aceito de propósito: `Date.UTC` normaliza, o
 * que faz a virada de ano funcionar sem caso especial.
 */
export function dayInMonth(year: number, monthIndex: number, day: number): Date {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, monthIndex, Math.min(day, lastDay)))
}

export function currentInvoiceCycle(card: CreditCardInput, today: Date): InvoiceCycle {
  const thisMonthClosing = dayInMonth(today.getUTCFullYear(), today.getUTCMonth(), card.closingDay)

  // No próprio dia do fechamento a fatura ainda é a que fecha hoje — uma
  // compra feita hoje entra nela, não na seguinte.
  const closesOn =
    today > thisMonthClosing
      ? dayInMonth(today.getUTCFullYear(), today.getUTCMonth() + 1, card.closingDay)
      : thisMonthClosing

  const previousClosing = dayInMonth(
    closesOn.getUTCFullYear(),
    closesOn.getUTCMonth() - 1,
    card.closingDay,
  )
  const from = new Date(previousClosing.getTime() + ONE_DAY_MS)

  // Vencimento menor que fechamento significa vencer no mês seguinte ao
  // fechamento — é o cartão que fecha dia 28 e vence dia 5.
  const dueMonthOffset = card.dueDay < card.closingDay ? 1 : 0
  const dueOn = dayInMonth(
    closesOn.getUTCFullYear(),
    closesOn.getUTCMonth() + dueMonthOffset,
    card.dueDay,
  )

  return { from, closesOn, dueOn }
}

export function daysUntil(date: Date, today: Date): number {
  return Math.round((date.getTime() - today.getTime()) / ONE_DAY_MS)
}
