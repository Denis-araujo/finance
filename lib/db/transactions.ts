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
    // Só CONFIRMADA: linhas importadas ficam PENDENTE_REVISAO até o usuário
    // confirmar o lote na tela de Importações, e até lá não devem aparecer
    // aqui nem entrar nos totais (ver spec da Importação, seção 6).
    where: { userId, status: 'CONFIRMADA' },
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
 *
 * O `tipo` entra na checagem da categoria pelo mesmo motivo: a UI só oferece
 * categorias compatíveis com o tipo do lançamento, mas nada impedia uma
 * chamada direta de pendurar uma categoria de receita numa despesa.
 */
export async function createTransaction(data: NovaTransacao) {
  if (data.categoryId) {
    const categoria = await prisma.category.count({
      where: { id: data.categoryId, userId: data.userId, tipo: data.tipo },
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

  // Mantém saldoAtual como o saldo corrente de fato — sem isso, "Saldo
  // consolidado" em Contas ficaria congelado no valor do seed. Cartão não tem
  // saldo (fatura é um conceito de sub-projeto futuro), por isso só ajusta
  // quando accountId está presente. Forma de array do $transaction para que
  // inserção e ajuste de saldo sejam atômicos.
  if (data.accountId) {
    const delta = data.tipo === 'RECEITA' ? data.valor : -data.valor
    const [transacao] = await prisma.$transaction([
      prisma.transaction.create({ data }),
      prisma.account.update({
        where: { id: data.accountId },
        data: { saldoAtual: { increment: delta } },
      }),
    ])
    return transacao
  }

  return prisma.transaction.create({ data })
}

/**
 * `updateMany` com `id` e `userId` no where, não `update` por `id` sozinho —
 * garante que um usuário não recategorize a transação de outro só porque
 * adivinhou o id. A checagem de posse (e de tipo) da categoria é a mesma
 * razão de `createTransaction`; por isso a transação é lida antes, para
 * saber contra qual tipo validar a categoria.
 */
export async function recategorize(
  id: string,
  userId: string,
  categoryId: string,
): Promise<boolean> {
  const transacao = await prisma.transaction.findFirst({
    where: { id, userId },
    select: { tipo: true },
  })
  if (!transacao) return false

  const categoria = await prisma.category.count({
    where: { id: categoryId, userId, tipo: transacao.tipo },
  })
  if (categoria === 0) return false

  const resultado = await prisma.transaction.updateMany({
    where: { id, userId },
    data: { categoryId },
  })
  return resultado.count > 0
}
