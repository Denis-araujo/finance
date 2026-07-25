import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { Sidebar } from '@/components/layout/Sidebar'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const sessao = await auth()
  if (!sessao?.user?.id) redirect('/login')

  // O middleware garante que há sessão, mas não consegue checar o
  // onboarding — ele roda no edge, sem Prisma.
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
