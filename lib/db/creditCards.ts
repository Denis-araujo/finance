import { prisma } from './client'

/**
 * Tradução dos campos em português do schema para o domínio em inglês —
 * mesmo papel de `lib/db/reports.ts` no Sub-projeto 3.
 */
export interface CreditCardRow {
  id: string
  name: string
  brand: string | null
  accountId: string
  accountName: string
  limit: number
  closingDay: number
  dueDay: number
}

export interface NewCreditCard {
  userId: string
  accountId: string
  name: string
  brand: string | null
  limit: number
  closingDay: number
  dueDay: number
}

export async function listCreditCards(userId: string): Promise<CreditCardRow[]> {
  const cards = await prisma.creditCard.findMany({
    where: { userId, arquivado: false },
    include: { account: true },
    orderBy: { criadoEm: 'asc' },
  })

  return cards.map((card) => ({
    id: card.id,
    name: card.nome,
    brand: card.bandeira,
    accountId: card.accountId,
    accountName: card.account.nome,
    limit: card.limite,
    closingDay: card.diaFechamento,
    dueDay: card.diaVencimento,
  }))
}

/**
 * Devolve false quando a conta não pertence ao usuário — mesma checagem de
 * posse de `createTransaction`: sem ela, uma chamada direta à Server Action
 * poderia pendurar um cartão numa conta de outro usuário e expor o nome dela
 * na listagem.
 */
export async function createCreditCard(data: NewCreditCard): Promise<boolean> {
  const owns = await prisma.account.count({
    where: { id: data.accountId, userId: data.userId },
  })
  if (owns === 0) return false

  await prisma.creditCard.create({
    data: {
      userId: data.userId,
      accountId: data.accountId,
      nome: data.name,
      bandeira: data.brand,
      limite: data.limit,
      diaFechamento: data.closingDay,
      diaVencimento: data.dueDay,
    },
  })

  return true
}
