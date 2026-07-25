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

/**
 * `accountId`/`creditCardId`/`categoryId` vêm do chamador — sem checar que
 * pertencem a `userId`, um usuário autenticado poderia, chamando a Server
 * Action direto (fora da UI), vincular a própria transação a uma conta ou
 * categoria de outro usuário e enxergar os dados dela (nome, cor,
 * instituição) através da própria listagem. `count` em vez de `findFirst`
 * porque só o pertencimento importa aqui, não o registro em si.
 */
export async function createTransaction(data: NovaTransacao) {
  if (data.categoryId) {
    const categoria = await prisma.category.count({
      where: { id: data.categoryId, userId: data.userId },
    })
    if (categoria === 0) throw new Error('Categoria não encontrada.')
  }
  if (data.accountId) {
    const conta = await prisma.account.count({
      where: { id: data.accountId, userId: data.userId },
    })
    if (conta === 0) throw new Error('Conta não encontrada.')
  }
  if (data.creditCardId) {
    const cartao = await prisma.creditCard.count({
      where: { id: data.creditCardId, userId: data.userId },
    })
    if (cartao === 0) throw new Error('Cartão não encontrado.')
  }

  return prisma.transaction.create({ data })
}

/**
 * `updateMany` com `id` e `userId` no where, não `update` por `id` sozinho —
 * garante que um usuário não recategorize a transação de outro só porque
 * adivinhou o id. A checagem de posse da categoria é a mesma razão de
 * `createTransaction`.
 */
export async function recategorize(
  id: string,
  userId: string,
  categoryId: string,
): Promise<boolean> {
  const categoria = await prisma.category.count({ where: { id: categoryId, userId } })
  if (categoria === 0) return false

  const resultado = await prisma.transaction.updateMany({
    where: { id, userId },
    data: { categoryId },
  })
  return resultado.count > 0
}
