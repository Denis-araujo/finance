export interface InstallmentInput {
  id: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  /** Quantas parcelas já apareceram como transação confirmada. */
  seenCount: number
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

/** Nunca negativo: dado inconsistente não pode virar "restam -1 parcelas". */
function remainingCountOf(item: InstallmentInput): number {
  return Math.max(0, item.totalCount - item.seenCount)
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
        nextNumber: item.seenCount + 1,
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
