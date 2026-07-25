import type { Prisma } from '@prisma/client'
import { prisma } from './client'

const INCLUDE = {
  creditCards: { where: { arquivado: false } },
} satisfies Prisma.AccountInclude

export type ContaComCartoes = Prisma.AccountGetPayload<{ include: typeof INCLUDE }>

export function listAccounts(userId: string): Promise<ContaComCartoes[]> {
  return prisma.account.findMany({
    where: { userId, arquivada: false },
    include: INCLUDE,
    orderBy: { criadoEm: 'asc' },
  })
}
