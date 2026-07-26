'use server'

import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { recategorize } from '@/lib/db/transactions'
import { confirmImport, deleteImportRow } from '@/lib/db/imports'

export type Resultado = { ok: true } | { ok: false; error: string }

/**
 * Reaproveita `recategorize` do Sub-projeto 1: a checagem de posse da
 * transação e de compatibilidade de tipo da categoria já vive lá, e duplicar
 * a regra aqui criaria dois lugares para o mesmo bug.
 */
export async function recategorizarLinha(
  transactionId: string,
  categoryId: string,
): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const atualizou = await recategorize(transactionId, sessao.user.id, categoryId)
  if (!atualizou) return { ok: false, error: 'Não foi possível recategorizar.' }

  revalidatePath('/importacoes')
  return { ok: true }
}

export async function excluirLinha(transactionId: string): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const excluiu = await deleteImportRow(transactionId, sessao.user.id)
  if (!excluiu) return { ok: false, error: 'Não foi possível excluir a linha.' }

  revalidatePath('/importacoes')
  return { ok: true }
}

export async function confirmarImportacao(importId: string): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const confirmou = await confirmImport(importId, sessao.user.id)
  if (!confirmou) {
    // `confirmImport` devolve false tanto para "não é seu" quanto para "já
    // foi confirmado" — do ponto de vista do usuário legítimo, que só vê os
    // próprios imports, o caso real é sempre o segundo.
    return { ok: false, error: 'Esta importação não está aguardando revisão.' }
  }

  revalidatePath('/importacoes')
  revalidatePath('/transacoes')
  revalidatePath('/contas')
  return { ok: true }
}
