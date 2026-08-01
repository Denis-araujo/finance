import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from './requireProfile'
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
  // Mesma regra que as pages aplicam, na mesma função: layout e page
  // renderizam em paralelo, então as duas precisam se defender sozinhas.
  const perfil = await requireProfile(
    sessao.user.id,
    await getProfile(sessao.user.id)
  )

  return (
    <div className="flex h-screen w-full bg-canvas">
      <Sidebar nomeUsuario={perfil.nome} subtitulo={sessao.user.email ?? ''} />
      <main className="h-screen flex-1 overflow-y-auto px-10 pt-7.5 pb-20">
        {children}
      </main>
    </div>
  )
}
