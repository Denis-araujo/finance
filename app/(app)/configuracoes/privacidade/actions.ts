'use server'

import { auth, signOut } from '@/lib/auth'
import { deleteUser } from '@/lib/db/users'

export type ActionResult = { ok: true } | { ok: false; error: string }

export async function excluirConta(confirmacao: string): Promise<ActionResult> {
  const session = await auth()
  const userId = session?.user?.id
  const email = session?.user?.email
  if (!userId || !email) return { ok: false, error: 'Sessão expirada.' }

  // O modal já compara antes de habilitar o botão, mas a validação que vale
  // é esta: uma chamada direta à ação não passa pelo modal.
  if (confirmacao.trim().toLowerCase() !== email.toLowerCase()) {
    return { ok: false, error: 'Digite seu e-mail exatamente como aparece acima.' }
  }

  // Apagar antes de deslogar. O cascade do schema leva contas, cartões,
  // transações, metas, orçamentos, regras e importações junto.
  await deleteUser(userId)

  // `signOut` redireciona: em produção, o `return` abaixo não é alcançado —
  // ele existe para satisfazer o tipo de retorno.
  await signOut({ redirectTo: '/login' })
  return { ok: true }
}
