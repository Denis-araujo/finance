import type { Prisma } from '@prisma/client'
import { prisma } from './client'

const INCLUDE = {
  category: true,
  account: true,
  creditCard: { include: { account: true } },
} satisfies Prisma.TransactionInclude

export type TransacaoComRelacoes = Prisma.TransactionGetPayload<{ include: typeof INCLUDE }>

export function listTransactions(userId: string): Promise<TransacaoComRelacoes[]> {
  return prisma.transaction.findMany({
    where: { userId },
    include: INCLUDE,
    orderBy: { data: 'desc' },
  })
}

type NovaTransacao = Pick<
  Prisma.TransactionUncheckedCreateInput,
  'userId' | 'descricao' | 'valor' | 'data' | 'tipo' | 'categoryId' | 'accountId' | 'creditCardId'
>

export function createTransaction(data: NovaTransacao) {
  return prisma.transaction.create({ data })
}

/**
 * `updateMany` com `id` e `userId` no where, não `update` por `id` sozinho —
 * garante que um usuário não recategorize a transação de outro só porque
 * adivinhou o id.
 */
export async function recategorize(
  id: string,
  userId: string,
  categoryId: string,
): Promise<boolean> {
  const resultado = await prisma.transaction.updateMany({
    where: { id, userId },
    data: { categoryId },
  })
  return resultado.count > 0
}
