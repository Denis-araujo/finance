export interface InstallmentInput {
  id: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  /** Data da primeira parcela (UTC) — usada para inferir o número da parcela de cada transação confirmada. */
  firstInstallmentDate: Date
  /** Datas das transações CONFIRMADA ligadas a este parcelamento. */
  confirmedDates: Date[]
}

export interface UpcomingInstallment {
  id: string
  description: string
  creditCardId: string
  nextNumber: number
  totalCount: number
  remainingCount: number
  remainingAmount: number
  installmentAmount: number
}

/**
 * Número da parcela (1-based) correspondente a uma data, dado o mês da
 * primeira parcela — meses inteiros decorridos, mais 1. Não usa dia do mês
 * de propósito: a parcela é mensal, o dia exato pode variar um pouco entre
 * faturas sem mudar a que parcela ela é.
 */
function installmentNumberFor(date: Date, firstInstallmentDate: Date): number {
  const months =
    (date.getUTCFullYear() - firstInstallmentDate.getUTCFullYear()) * 12 +
    (date.getUTCMonth() - firstInstallmentDate.getUTCMonth())
  return months + 1
}

/**
 * Maior número de parcela confirmado até agora. Usa o número real da
 * parcela (via `firstInstallmentDate`), não a contagem de transações — uma
 * compra cuja primeira transação confirmada é a "Parcela 2/5" (ex.: o
 * usuário só começou a importar faturas depois da parcela 1) já está na
 * parcela 2, não na 1, mesmo tendo só 1 transação confirmada. Toma o máximo
 * em vez do último item do array para tolerar confirmação fora de ordem.
 * Nunca throws, nunca excede totalCount nem fica negativo.
 */
function confirmedThroughNumber(item: InstallmentInput): number {
  const numbers = item.confirmedDates.map((date) =>
    installmentNumberFor(date, item.firstInstallmentDate),
  )
  const highest = numbers.length === 0 ? 0 : Math.max(...numbers)
  return Math.min(Math.max(0, highest), item.totalCount)
}

/** Nunca negativo: dado inconsistente não pode virar "restam -1 parcelas". */
function remainingCountOf(item: InstallmentInput): number {
  return Math.max(0, item.totalCount - confirmedThroughNumber(item))
}

export function upcomingInstallments(items: InstallmentInput[]): UpcomingInstallment[] {
  return items
    .filter((item) => remainingCountOf(item) > 0)
    .map((item) => {
      const remainingCount = remainingCountOf(item)
      return {
        id: item.id,
        description: item.description,
        creditCardId: item.creditCardId,
        nextNumber: confirmedThroughNumber(item) + 1,
        totalCount: item.totalCount,
        remainingCount,
        remainingAmount: remainingCount * item.installmentAmount,
        installmentAmount: item.installmentAmount,
      }
    })
    .sort((a, b) => b.remainingAmount - a.remainingAmount)
}

export function committedAmount(items: InstallmentInput[]): number {
  return items.reduce(
    (total, item) => total + remainingCountOf(item) * item.installmentAmount,
    0,
  )
}
