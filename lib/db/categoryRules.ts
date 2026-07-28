import type { Prisma } from '@prisma/client'
import { prisma } from './client'

const INCLUDE = { category: true } satisfies Prisma.CategoryRuleInclude

export type RegraComCategoria = Prisma.CategoryRuleGetPayload<{ include: typeof INCLUDE }>

/**
 * Ordena por padrão para a lista ficar estável entre renders. O desempate do
 * matching por especificidade não depende desta ordem (ver matchRule).
 */
export function listCategoryRules(userId: string): Promise<RegraComCategoria[]> {
  return prisma.categoryRule.findMany({
    where: { userId },
    include: INCLUDE,
    orderBy: { padraoDescricao: 'asc' },
  })
}

/**
 * Retorna false quando a categoria não pertence ao usuário — mesma checagem
 * de posse de `createTransaction`: sem ela, uma chamada direta à Server
 * Action poderia pendurar uma regra numa categoria de outro usuário e expor
 * o nome e a cor dela na listagem de regras.
 */
export async function createCategoryRule(
  userId: string,
  padraoDescricao: string,
  categoryId: string,
): Promise<boolean> {
  const categoria = await prisma.category.count({ where: { id: categoryId, userId } })
  if (categoria === 0) return false

  await prisma.categoryRule.create({
    data: { userId, padraoDescricao, categoryId },
  })
  return true
}

/**
 * `updateMany`/`deleteMany` com `userId` no where, não `update`/`delete` por
 * `id` sozinho — impede que um usuário mexa na regra de outro por adivinhar
 * o id. Mesmo padrão de `recategorize`.
 */
export async function toggleCategoryRule(
  id: string,
  userId: string,
  ativa: boolean,
): Promise<boolean> {
  const resultado = await prisma.categoryRule.updateMany({
    where: { id, userId },
    data: { ativa },
  })
  return resultado.count > 0
}

export async function deleteCategoryRule(id: string, userId: string): Promise<boolean> {
  const resultado = await prisma.categoryRule.deleteMany({ where: { id, userId } })
  return resultado.count > 0
}
