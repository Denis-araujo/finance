import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { userExists } from '@/lib/db/users'
import { Sidebar } from '@/components/layout/Sidebar'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const sessao = await auth()
  if (!sessao?.user?.id) redirect('/login')

  // O middleware garante que há sessão, mas não consegue checar nem a
  // existência do usuário nem o onboarding — ele roda no edge, sem Prisma.
  //
  // A checagem de existência vem antes: como o JWT sobrevive ao usuário, um
  // cookie órfão chegaria aqui sem perfil e seria mandado para o onboarding,
  // que não teria como terminar (o upsert do perfil esbarra na FK).
  if (!(await userExists(sessao.user.id))) {
    redirect('/api/sessao-invalida')
  }

  const perfil = await getProfile(sessao.user.id)
  if (!perfil?.onboardingConcluido) {
    redirect('/boas-vindas')
  }

  return (
    <div className="flex h-screen w-full bg-canvas">
      <Sidebar nomeUsuario={perfil.nome} subtitulo={sessao.user.email ?? ''} />
      <main className="h-screen flex-1 overflow-y-auto px-10 pt-7.5 pb-20">
        {children}
      </main>
    </div>
  )
}
