import { Prisma } from '@prisma/client'
import type { FindOrCreateMerchantInput } from '@/lib/ingest/types'
import { prisma } from './client'

/**
 * Atômica graças à constraint `@@unique([userId, merchantKey])`: duas
 * importações simultâneas com a mesma chave acabam no mesmo registro.
 * Não atualiza `nomeExibicao` de um merchant que já existe.
 */
export async function findOrCreateMerchant(input: FindOrCreateMerchantInput): Promise<string> {
  const where = { userId_merchantKey: { userId: input.userId, merchantKey: input.merchantKey } }
  try {
    const merchant = await prisma.merchant.upsert({
      where,
      update: {},
      create: {
        userId: input.userId,
        merchantKey: input.merchantKey,
        nomeExibicao: input.nomeExibicao,
      },
    })
    return merchant.id
  } catch (error) {
    // Corrida entre dois upserts: o outro criou primeiro, então basta ler.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const merchant = await prisma.merchant.findUniqueOrThrow({ where })
      return merchant.id
    }
    throw error
  }
}
