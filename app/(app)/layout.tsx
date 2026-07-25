import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { onboardingConcluido } from '@/lib/db/profile'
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
  if (!(await onboardingConcluido(sessao.user.id))) {
    redirect('/boas-vindas')
  }

  return (
    <div className="flex h-screen w-full bg-canvas">
      <Sidebar />
      <main className="h-screen flex-1 overflow-y-auto px-10 pt-7.5 pb-20">
        {children}
      </main>
    </div>
  )
}
