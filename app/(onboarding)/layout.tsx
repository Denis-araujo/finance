import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { userExists } from '@/lib/db/users'

/**
 * Espelha o guard de `(app)/layout.tsx`. Sem ele, um cookie que aponta para
 * um usuário apagado entra no onboarding e só descobre o problema no fim,
 * quando o upsert do perfil esbarra na foreign key — um beco sem saída, com
 * erro que não explica nada a quem está usando.
 */
export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const sessao = await auth()
  if (!sessao?.user?.id) redirect('/login')

  if (!(await userExists(sessao.user.id))) {
    redirect('/api/sessao-invalida')
  }

  return children
}
