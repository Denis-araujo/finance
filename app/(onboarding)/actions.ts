'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { upsertProfile } from '@/lib/db/profile'
import { createDefaultCategories } from '@/lib/db/categories'
import { auth } from '@/lib/auth'
import { parseMoney } from '@/lib/finance/money'

export type Resultado = { ok: true } | { ok: false; error: string }

const schema = z.object({
  nome: z.string().trim().min(1, { message: 'Informe seu nome.' }),
  pais: z.string().min(2),
  moedaBase: z.enum(['BRL', 'USD', 'EUR', 'GBP']),
  objetivo: z.enum(['ECONOMIZAR', 'ORGANIZAR', 'DIVIDAS', 'INVESTIR', 'CARTOES']),
  recebeSalarioFixo: z.boolean(),
  salarioAproximado: z.string(),
  diaPagamento: z.string(),
})

export type DadosOnboarding = z.infer<typeof schema>

export async function salvarPerfil(dados: DadosOnboarding): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) {
    return { ok: false, error: 'Sessão expirada.' }
  }

  const parsed = schema.safeParse(dados)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message }
  }

  const d = parsed.data

  // Renda variável não tem valor nem dia de pagamento — os passos foram
  // pulados, então qualquer valor que chegue aqui é resíduo de UI.
  const salario = d.recebeSalarioFixo
    ? parseMoney(d.salarioAproximado, d.moedaBase)
    : null
  const diaPagamento = d.recebeSalarioFixo ? d.diaPagamento || null : null

  const campos = {
    nome: d.nome.trim(),
    pais: d.pais,
    moedaBase: d.moedaBase,
    objetivo: d.objetivo,
    recebeSalarioFixo: d.recebeSalarioFixo,
    salarioAproximado: salario,
    diaPagamento,
    onboardingConcluido: true,
  }

  await upsertProfile(sessao.user.id, campos)
  await createDefaultCategories(sessao.user.id)

  revalidatePath('/dashboard')
  return { ok: true }
}
