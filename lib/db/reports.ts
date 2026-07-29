import type { Account, Prisma } from '@prisma/client'
import type { AccountBalance } from '@/lib/finance/netWorth'
import type { AggregableTransaction } from '@/lib/finance/series'
import { prisma } from './client'

const INCLUDE = {
  category: true,
  account: true,
  creditCard: true,
} satisfies Prisma.TransactionInclude

/**
 * Estende o mínimo que as agregações precisam com o que a interface exibe
 * (descrição, nome e cor da categoria, nome da conta), para as telas não
 * precisarem de um segundo lookup por id.
 */
export interface ReportTransaction extends AggregableTransaction {
  id: string
  description: string
  categoryName: string | null
  categoryColor: string | null
  accountName: string | null
  /** Necessário para separar transações por cartão (Sub-projeto 4). */
  creditCardId: string | null
}

/**
 * Uma única consulta de janela alimenta a tela inteira: as agregações são
 * funções puras sobre este resultado, não `groupBy` no banco (ver spec,
 * seção 3).
 *
 * Só `CONFIRMADA`, pela mesma razão de `listTransactions`: linha importada e
 * ainda não revisada não entra no `saldoAtual` da conta, então também não
 * pode entrar nos gráficos — o Dashboard ficaria incoerente com Contas.
 */
export async function findTransactionsInRange(
  userId: string,
  from: Date,
  to: Date,
): Promise<ReportTransaction[]> {
  const rows = await prisma.transaction.findMany({
    where: { userId, status: 'CONFIRMADA', data: { gte: from, lte: to } },
    include: INCLUDE,
    orderBy: { data: 'desc' },
  })

  return rows.map((row) => ({
    id: row.id,
    date: row.data,
    amount: row.valor,
    kind: row.tipo,
    categoryId: row.categoryId,
    description: row.descricao,
    categoryName: row.category?.nome ?? null,
    categoryColor: row.category?.cor ?? null,
    // Transação de cartão não tem conta; mostrar o nome do cartão é mais
    // útil que deixar em branco.
    accountName: row.account?.nome ?? row.creditCard?.nome ?? null,
    creditCardId: row.creditCardId,
  }))
}

export async function findAccountBalances(userId: string): Promise<AccountBalance[]> {
  const accounts = await prisma.account.findMany({
    where: { userId, arquivada: false },
    orderBy: { criadoEm: 'asc' },
  })

  return accounts.map(toAccountBalance)
}

/**
 * Ponto único de tradução entre os campos em português do schema e os tipos
 * de domínio em inglês. Concentrar aqui é o que permite lib/finance/ ser
 * inteiramente inglês sem tocar no Prisma.
 */
function toAccountBalance(account: Account): AccountBalance {
  return {
    name: account.nome,
    institution: account.instituicao,
    type: account.tipo,
    balance: account.saldoAtual,
  }
}
