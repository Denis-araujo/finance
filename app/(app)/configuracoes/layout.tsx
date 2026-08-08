import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from '../requireProfile'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { SettingsNav } from './SettingsNav'

/**
 * Shell das Configurações: cabeçalho e navegação lateral ficam aqui, e cada
 * seção é uma rota filha que busca só o que precisa (decisão 2 do spec) —
 * Perfil consulta o banco, Aparência não consulta nada.
 *
 * O perfil é carregado uma vez, para o cabeçalho.
 */
export default async function ConfiguracoesLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const sessao = (await auth())!
  const userId = sessao.user!.id!

  const perfil = await requireProfile(userId, await getProfile(userId))

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Configurações"
        subtitulo="Gerencie sua conta, preferências e integrações"
        nomeUsuario={perfil.nome}
        email={sessao.user!.email ?? ''}
      />

      <div className="grid items-start gap-6 md:grid-cols-[220px_1fr]">
        <SettingsNav />
        <div className="flex min-w-0 flex-col gap-5">{children}</div>
      </div>
    </div>
  )
}
