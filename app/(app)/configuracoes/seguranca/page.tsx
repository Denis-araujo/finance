import { auth } from '@/lib/auth'
import { hasPassword } from '@/lib/db/users'
import { Card, CardTitle } from '@/components/ui/Card'
import { BlocoFuturo } from '@/components/layout/BlocoFuturo'
import { SenhaForm } from './SenhaForm'

/**
 * Quem decide o que renderizar é o servidor: conta criada por OAuth não tem
 * `passwordHash`, e mostrar um formulário de troca de senha para ela seria
 * um caminho que só falha no fim.
 */
export default async function SegurancaSettingsPage() {
  const sessao = (await auth())!
  const temSenha = await hasPassword(sessao.user!.id!)

  return (
    <>
      <Card>
        <CardTitle>Senha</CardTitle>
        {temSenha ? (
          <div className="mt-4">
            <SenhaForm />
          </div>
        ) : (
          <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
            Você entra no Echo pela sua conta do Google, então não há senha
            para alterar aqui. Sua senha é gerenciada pelo Google.
          </p>
        )}
      </Card>

      <BlocoFuturo
        titulo="Autenticação em duas etapas"
        descricao="Exigir um código extra além da senha ao entrar na conta."
      />
      <BlocoFuturo
        titulo="Login biométrico"
        descricao="Entrar com digital ou reconhecimento facial."
      />
      <BlocoFuturo
        titulo="Sessões ativas"
        descricao="Ver de quais dispositivos sua conta está conectada e encerrar sessões."
      />
    </>
  )
}
