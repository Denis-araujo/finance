import { redirect } from 'next/navigation'
import { userExists } from '@/lib/db/users'
import type { UserProfile } from '@prisma/client'

/**
 * Garante que a página tem um perfil com onboarding concluído, ou sai da
 * página redirecionando.
 *
 * Existe porque layout e page renderizam **em paralelo** no App Router: o
 * guard do layout não chega a tempo de impedir que a page use o perfil, e as
 * pages compensavam isso com `profile!` — uma asserção que estoura assim que
 * a suposição falha.
 *
 * Recebe o perfil já buscado em vez de buscá-lo, para não desfazer o
 * `Promise.all` das pages nem gastar uma consulta a mais. `userExists` só
 * roda quando não há perfil, que é o caminho raro: é ele que distingue
 * "conta apagada" (cookie órfão, sessão precisa morrer) de "onboarding
 * pendente" (fluxo normal de quem acabou de se cadastrar).
 */
export async function requireProfile(
  userId: string,
  profile: UserProfile | null
): Promise<UserProfile> {
  if (profile?.onboardingConcluido) return profile

  if (!(await userExists(userId))) {
    redirect('/api/sessao-invalida')
  }
  redirect('/boas-vindas')
}
