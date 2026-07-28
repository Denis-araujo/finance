'use server'

import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import {
  createCategoryRule,
  toggleCategoryRule,
  deleteCategoryRule,
} from '@/lib/db/categoryRules'

export type Resultado = { ok: true } | { ok: false; error: string }

/**
 * Padrão vazio é recusado aqui, e não só no matching: uma regra com padrão
 * em branco casaria com toda descrição e categorizaria o extrato inteiro de
 * uma vez. `matchRule` também ignora esse caso, como defesa em profundidade.
 */
export async function criarRegra(
  padraoDescricao: string,
  categoryId: string,
): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const padrao = padraoDescricao.trim()
  if (padrao === '') return { ok: false, error: 'Informe um texto para a regra.' }

  const criou = await createCategoryRule(sessao.user.id, padrao, categoryId)
  if (!criou) return { ok: false, error: 'Categoria não encontrada.' }

  revalidatePath('/transacoes')
  return { ok: true }
}

export async function alternarRegraAtiva(id: string, ativa: boolean): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const atualizou = await toggleCategoryRule(id, sessao.user.id, ativa)
  if (!atualizou) return { ok: false, error: 'Não foi possível atualizar a regra.' }

  revalidatePath('/transacoes')
  return { ok: true }
}

export async function excluirRegra(id: string): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const excluiu = await deleteCategoryRule(id, sessao.user.id)
  if (!excluiu) return { ok: false, error: 'Não foi possível excluir a regra.' }

  revalidatePath('/transacoes')
  return { ok: true }
}
