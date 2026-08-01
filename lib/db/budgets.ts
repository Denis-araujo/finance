import { prisma } from './client'

export interface BudgetLimitRow {
  categoryId: string
  monthlyAmount: number
  /** Mês da linha que valeu — pode ser anterior ao consultado (fallback). */
  month: Date
}

/**
 * Limites vigentes no mês: a linha do próprio mês ou, na falta dela, a mais
 * recente já definida para aquela categoria.
 *
 * O fallback é de **leitura**: nada é gravado. Copiar as linhas na virada do
 * mês exigiria um job agendado que o projeto não tem, e um mês sem execução
 * deixaria o usuário sem orçamento nenhum (ver spec, decisão 6).
 */
export async function currentBudgetLimits(
  userId: string,
  month: Date,
): Promise<BudgetLimitRow[]> {
  const rows = await prisma.budget.findMany({
    where: { userId, mesReferencia: { lte: month } },
    orderBy: { mesReferencia: 'desc' },
  })

  // Com a ordem decrescente, a primeira linha de cada categoria é a mais
  // recente que já valeu.
  const latest = new Map<string, BudgetLimitRow>()
  for (const row of rows) {
    if (latest.has(row.categoryId)) continue
    latest.set(row.categoryId, {
      categoryId: row.categoryId,
      monthlyAmount: row.valorMensal,
      month: row.mesReferencia,
    })
  }

  return [...latest.values()]
}

/**
 * Devolve false quando a categoria não pertence ao usuário — mesma checagem
 * de posse de `createCreditCard`.
 */
export async function setBudgetLimit(data: {
  userId: string
  categoryId: string
  month: Date
  monthlyAmount: number
}): Promise<boolean> {
  const owns = await prisma.category.count({
    where: { id: data.categoryId, userId: data.userId },
  })
  if (owns === 0) return false

  await prisma.budget.upsert({
    where: {
      userId_categoryId_mesReferencia: {
        userId: data.userId,
        categoryId: data.categoryId,
        mesReferencia: data.month,
      },
    },
    create: {
      userId: data.userId,
      categoryId: data.categoryId,
      mesReferencia: data.month,
      valorMensal: data.monthlyAmount,
    },
    update: { valorMensal: data.monthlyAmount },
  })

  return true
}
