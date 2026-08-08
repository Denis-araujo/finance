'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import type { Objetivo } from '@prisma/client'
import { auth } from '@/lib/auth'
import { getProfile, updateProfile } from '@/lib/db/profile'
import { parseMoney } from '@/lib/finance/money'
import { PAISES, DIAS_PAGAMENTO, OBJETIVOS } from '@/lib/finance/types'

export type ActionResult = { ok: true } | { ok: false; error: string }

/**
 * `moedaBase` e `email` não estão aqui de propósito: campo travado que
 * trafega pelo cliente é campo editável, porque uma chamada direta à ação
 * não passa pelo formulário (decisão 3 do spec).
 */
const perfilSchema = z.object({
  nome: z.string().trim().min(1, { message: 'Informe seu nome.' }),
  // As listas são as mesmas que o onboarding consome. Duas telas escrevendo
  // no mesmo campo a partir de listas diferentes criam valor que só uma
  // delas sabe exibir — por isso a validação aponta para a fonte, em vez de
  // repetir os códigos aqui.
  pais: z.string().refine((code) => PAISES.some((pais) => pais.code === code), {
    message: 'Selecione um país da lista.',
  }),
  objetivo: z.string().refine(
    (id) => OBJETIVOS.some((objetivo) => objetivo.id === id),
    { message: 'Selecione um objetivo da lista.' },
  ),
  recebeSalarioFixo: z.boolean(),
  salarioAproximado: z.string(),
  diaPagamento: z
    .string()
    .refine(
      (dia) => dia === '' || DIAS_PAGAMENTO.some((opcao) => opcao === dia),
      { message: 'Selecione um dia de pagamento da lista.' },
    ),
})

export type PerfilData = {
  nome: string
  pais: string
  objetivo: Objetivo
  recebeSalarioFixo: boolean
  salarioAproximado: string
  diaPagamento: string
}

export async function salvarPerfil(data: PerfilData): Promise<ActionResult> {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return { ok: false, error: 'Sessão expirada.' }

  const parsed = perfilSchema.safeParse(data)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const perfil = await getProfile(userId)
  if (!perfil) return { ok: false, error: 'Perfil não encontrado.' }

  // Desmarcar o salário fixo limpa os dependentes: o onboarding pula esses
  // passos quando a resposta é não, e manter os valores antigos deixaria um
  // salário fantasma alimentando cálculo de verdade.
  let salarioAproximado: number | null = null
  let diaPagamento: string | null = null

  if (parsed.data.recebeSalarioFixo) {
    if (parsed.data.salarioAproximado.trim() !== '') {
      // A moeda vem do banco, nunca do formulário.
      const centavos = parseMoney(parsed.data.salarioAproximado, perfil.moedaBase)
      if (centavos === null || centavos <= 0 || centavos > 2_147_483_647) {
        return { ok: false, error: 'Informe um salário válido.' }
      }
      salarioAproximado = centavos
    }
    diaPagamento = parsed.data.diaPagamento === '' ? null : parsed.data.diaPagamento
  }

  await updateProfile(userId, {
    nome: parsed.data.nome,
    pais: parsed.data.pais,
    objetivo: parsed.data.objetivo as Objetivo,
    recebeSalarioFixo: parsed.data.recebeSalarioFixo,
    salarioAproximado,
    diaPagamento,
  })

  revalidatePath('/configuracoes/perfil')
  return { ok: true }
}
