import type { Category } from '@prisma/client'
import { prisma } from './client'

export type { Category }

export function listCategories(userId: string): Promise<Category[]> {
  return prisma.category.findMany({
    where: { userId },
    orderBy: { nome: 'asc' },
  })
}
