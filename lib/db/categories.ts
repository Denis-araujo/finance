import type { Category, Prisma } from '@prisma/client'
import { prisma } from './client'

export type { Category }

export function listCategories(userId: string): Promise<Category[]> {
  return prisma.category.findMany({
    where: { userId },
    orderBy: { nome: 'asc' },
  })
}

type NovaCategoria = Pick<Prisma.CategoryUncheckedCreateInput, 'userId' | 'nome' | 'icone' | 'cor' | 'tipo'>

export function createCategory(data: NovaCategoria): Promise<Category> {
  return prisma.category.create({ data })
}

const CATEGORIAS_PADRAO = [
  { nome: 'Alimentação', icone: '🍽️', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' as const },
  { nome: 'Transporte', icone: '🚗', cor: 'oklch(50% 0.13 70)', tipo: 'DESPESA' as const },
  { nome: 'Moradia', icone: '🏠', cor: 'oklch(56% 0.16 275)', tipo: 'DESPESA' as const },
  { nome: 'Lazer', icone: '🎮', cor: 'oklch(60% 0.13 155)', tipo: 'DESPESA' as const },
  { nome: 'Saúde', icone: '🏥', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' as const },
  { nome: 'Assinaturas', icone: '📱', cor: 'oklch(50% 0.13 70)', tipo: 'DESPESA' as const },
  { nome: 'Salário', icone: '💰', cor: 'oklch(60% 0.13 155)', tipo: 'RECEITA' as const },
  { nome: 'Freelance', icone: '💻', cor: 'oklch(56% 0.16 275)', tipo: 'RECEITA' as const },
]

/**
 * Roda uma vez ao concluir o onboarding. Idempotente por design — se o
 * usuário já tem alguma categoria (onboarding rodou de novo, ou o seed de
 * dev já populou), não cria nada, pra nunca duplicar.
 */
export async function createDefaultCategories(userId: string): Promise<void> {
  const existentes = await prisma.category.count({ where: { userId } })
  if (existentes > 0) return

  await prisma.category.createMany({
    data: CATEGORIAS_PADRAO.map((c) => ({ userId, ...c })),
  })
}
