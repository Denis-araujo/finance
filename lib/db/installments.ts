import { dayInMonth } from '@/lib/finance/invoice'
import { prisma } from './client'

export interface InstallmentRow {
  id: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  /** Data da primeira parcela (UTC). */
  firstInstallmentDate: Date
  /** Datas das transações CONFIRMADA ligadas a este parcelamento. */
  confirmedDates: Date[]
}

export interface FindOrCreateInstallmentInput {
  userId: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  currentNumber: number
  transactionDate: Date
}

/**
 * Só conta transações CONFIRMADA, e omite parcelamentos que não têm
 * nenhuma. Isso resolve dois casos de uma vez: a importação grava as linhas
 * como PENDENTE_REVISAO (então o parcelamento não aparece antes de o lote
 * ser confirmado), e um `Installment` que ficou órfão — porque o lote nunca
 * foi confirmado ou a linha foi excluída na revisão — some da tela em vez de
 * virar uma entrada fantasma com "restam 5 parcelas".
 */
export async function listInstallments(userId: string): Promise<InstallmentRow[]> {
  const items = await prisma.installment.findMany({
    where: { userId },
    include: {
      transactions: { where: { status: 'CONFIRMADA' }, select: { data: true } },
    },
    orderBy: { criadoEm: 'desc' },
  })

  return items
    .filter((item) => item.transactions.length > 0)
    .map((item) => ({
      id: item.id,
      creditCardId: item.creditCardId,
      description: item.descricao,
      totalCount: item.numeroParcelas,
      installmentAmount: Math.round(item.valorTotal / item.numeroParcelas),
      firstInstallmentDate: item.primeiraData,
      confirmedDates: item.transactions.map((transaction) => transaction.data),
    }))
}

/**
 * A chave é (cartão, descrição limpa, total de parcelas): duas parcelas da
 * mesma compra chegam em faturas de meses diferentes, em importações
 * separadas, então o agrupamento precisa sobreviver a isso e não pode
 * acontecer só dentro de um arquivo.
 *
 * Risco aceito e registrado na spec (decisão 5): duas compras distintas na
 * mesma loja, com o mesmo número de parcelas, em meses diferentes, seriam
 * fundidas — o contador de parcelas ficaria errado. É raro e o estrago é
 * pequeno.
 */
export async function findOrCreateInstallment(
  input: FindOrCreateInstallmentInput,
): Promise<string> {
  const existing = await prisma.installment.findFirst({
    where: {
      userId: input.userId,
      creditCardId: input.creditCardId,
      descricao: input.description,
      numeroParcelas: input.totalCount,
    },
  })
  if (existing) return existing.id

  // Recua `currentNumber - 1` meses: a parcela 3 vista em julho significa
  // que a compra foi em maio. `dayInMonth` limita ao último dia real do mês
  // de destino, senão 31 de março recuando um mês viraria 3 de março.
  const date = input.transactionDate
  const firstDate = dayInMonth(
    date.getUTCFullYear(),
    date.getUTCMonth() - (input.currentNumber - 1),
    date.getUTCDate(),
  )

  const created = await prisma.installment.create({
    data: {
      userId: input.userId,
      creditCardId: input.creditCardId,
      descricao: input.description,
      // Estimativa: a fatura só informa o valor de uma parcela. O erro de
      // centavos é inofensivo porque valorTotal só alimenta exibição.
      valorTotal: input.installmentAmount * input.totalCount,
      numeroParcelas: input.totalCount,
      primeiraData: firstDate,
    },
  })

  return created.id
}
