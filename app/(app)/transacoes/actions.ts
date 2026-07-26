'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { createTransaction, recategorize } from '@/lib/db/transactions'
import { createCategory } from '@/lib/db/categories'
import { parseMoney } from '@/lib/finance/money'

export type Resultado = { ok: true } | { ok: false; error: string }

const schemaNovaTransacao = z.object({
  descricao: z.string().trim().min(1, { message: 'Informe uma descrição.' }),
  valor: z.string().min(1, { message: 'Informe um valor.' }),
  data: z.string().min(1, { message: 'Informe uma data.' }),
  tipo: z.enum(['RECEITA', 'DESPESA']),
  categoryId: z.string().nullable(),
  accountId: z.string().nullable(),
  creditCardId: z.string().nullable(),
  moeda: z.enum(['BRL', 'USD', 'EUR', 'GBP']),
})

export type DadosNovaTransacao = z.infer<typeof schemaNovaTransacao>

export async function criarTransacao(dados: DadosNovaTransacao): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) {
    return { ok: false, error: 'Sessão expirada.' }
  }

  const parsed = schemaNovaTransacao.safeParse(dados)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message }
  }
  const d = parsed.data

  if (!d.accountId && !d.creditCardId) {
    return { ok: false, error: 'Escolha uma conta ou um cartão.' }
  }
  if (d.accountId && d.creditCardId) {
    return { ok: false, error: 'Escolha só uma conta ou um cartão, não os dois.' }
  }

  const valor = parseMoney(d.valor, d.moeda)
  if (valor === null || valor <= 0) {
    return { ok: false, error: 'Valor inválido.' }
  }

  try {
    await createTransaction({
      userId: sessao.user.id,
      descricao: d.descricao.trim(),
      valor,
      data: new Date(d.data),
      tipo: d.tipo,
      categoryId: d.categoryId,
      accountId: d.accountId,
      creditCardId: d.creditCardId,
    })
  } catch (erro) {
    // createTransaction lança quando categoryId/accountId/creditCardId não
    // pertencem ao usuário — só alcançável chamando a Action fora da UI,
    // já que a UI só oferece as próprias contas/categorias do usuário.
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível criar a transação.'
    return { ok: false, error: mensagem }
  }

  revalidatePath('/transacoes')
  return { ok: true }
}

const schemaCriarCategoria = z.object({
  nome: z.string().trim().min(1, { message: 'Informe um nome para a categoria.' }),
  cor: z.string().min(1),
})

export type DadosNovaCategoria = z.infer<typeof schemaCriarCategoria>

export async function criarCategoria(dados: DadosNovaCategoria): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) {
    return { ok: false, error: 'Sessão expirada.' }
  }

  const parsed = schemaCriarCategoria.safeParse(dados)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message }
  }

  await createCategory({
    userId: sessao.user.id,
    nome: parsed.data.nome.trim(),
    cor: parsed.data.cor,
    // O design não tem seletor de tipo nem de ícone no formulário — o
    // painel é todo enquadrado como "% dos gastos" (DESPESA).
    tipo: 'DESPESA',
    icone: '🏷️',
  })

  revalidatePath('/transacoes')
  return { ok: true }
}

export async function recategorizarTransacao(
  transactionId: string,
  categoryId: string,
): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) {
    return { ok: false, error: 'Sessão expirada.' }
  }

  const atualizou = await recategorize(transactionId, sessao.user.id, categoryId)
  if (!atualizou) {
    // Cobre tanto "transação não é sua" quanto "categoria não é sua" — as
    // duas colapsam no mesmo `false` de `recategorize`, e do ponto de vista
    // do usuário legítimo (que só vê suas próprias transações e categorias
    // na UI) o resultado prático é o mesmo: a ação não é permitida.
    return { ok: false, error: 'Não foi possível recategorizar.' }
  }

  revalidatePath('/transacoes')
  return { ok: true }
}
