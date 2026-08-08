import { auth } from '@/lib/auth'
import { Card, CardTitle } from '@/components/ui/Card'
import { ExcluirContaModal } from './ExcluirContaModal'

export default async function PrivacidadeSettingsPage() {
  const sessao = (await auth())!
  const email = sessao.user!.email ?? ''

  return (
    <>
      <Card>
        <CardTitle>Seus dados</CardTitle>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
          Baixe um arquivo com tudo o que o Echo guarda sobre você: perfil,
          contas, cartões, transações, parcelas, orçamentos, metas, regras e
          importações. Segredos de acesso, como sua senha, não vão no arquivo.
        </p>
        <a
          href="/api/configuracoes/export"
          className="mt-4 inline-block rounded-control border border-line px-4 py-2.5 text-[12.5px] font-semibold text-ink transition-colors hover:border-accent"
        >
          Exportar meus dados
        </a>
      </Card>

      <Card className="border-danger">
        <CardTitle>Excluir conta</CardTitle>
        <p className="mt-3 mb-4 text-[13px] leading-relaxed text-ink-soft">
          Remove permanentemente seus dados. Esta ação não pode ser desfeita.
        </p>
        <ExcluirContaModal email={email} />
      </Card>
    </>
  )
}
