'use server'

import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { auth } from '@/lib/auth'
import { findPasswordHash, updatePassword } from '@/lib/db/users'

export type ActionResult = { ok: true } | { ok: false; error: string }

const senhaSchema = z
  .object({
    senhaAtual: z.string().min(1, { message: 'Informe sua senha atual.' }),
    novaSenha: z
      .string()
      .min(8, { message: 'A nova senha precisa ter ao menos 8 caracteres.' }),
    confirmacao: z.string(),
  })
  .refine((dados) => dados.novaSenha === dados.confirmacao, {
    message: 'A confirmação não confere com a nova senha.',
    path: ['confirmacao'],
  })

export type SenhaData = z.infer<typeof senhaSchema>

export async function alterarSenha(data: SenhaData): Promise<ActionResult> {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return { ok: false, error: 'Sessão expirada.' }

  const parsed = senhaSchema.safeParse(data)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const hashAtual = await findPasswordHash(userId)
  if (hashAtual === null) {
    return {
      ok: false,
      error: 'Sua conta entra pelo Google e não tem senha para alterar.',
    }
  }

  const confere = await bcrypt.compare(parsed.data.senhaAtual, hashAtual)
  if (!confere) return { ok: false, error: 'Senha atual incorreta.' }

  // Custo 12, o mesmo do cadastro em app/(auth)/actions.ts — dois custos
  // diferentes na mesma base é o tipo de divergência que ninguém percebe.
  await updatePassword(userId, await bcrypt.hash(parsed.data.novaSenha, 12))

  // A sessão é JWT: não há registro de sessão para invalidar, então trocar a
  // senha não derruba outros dispositivos. A tela não promete o contrário.
  return { ok: true }
}
