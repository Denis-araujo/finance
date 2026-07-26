import Link from 'next/link'
import { auth } from '@/lib/auth'
import { listAccounts } from '@/lib/db/accounts'
import { listImports } from '@/lib/db/imports'
import { Card, CardEyebrow } from '@/components/ui/Card'
import { UploadForm } from './UploadForm'

const ROTULO_STATUS: Record<string, string> = {
  PROCESSANDO: 'Processando',
  AGUARDANDO_REVISAO: 'Aguardando revisão',
  CONCLUIDA: 'Concluída',
  FALHOU: 'Falhou',
}

export default async function ImportacoesPage() {
  const userId = (await auth())!.user!.id!

  const [contas, importacoes] = await Promise.all([listAccounts(userId), listImports(userId)])

  return (
    <div className="flex flex-col gap-7">
      <header>
        <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">Importações</h1>
        <p className="mt-0.5 text-sm text-ink-soft">
          Traga o extrato ou a fatura do seu banco em CSV
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Nova importação</CardEyebrow>
        <UploadForm contas={contas} />
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Histórico</CardEyebrow>
        <Card className="p-6">
          {importacoes.length === 0 ? (
            <p className="text-sm text-ink-soft">Nenhuma importação ainda.</p>
          ) : (
            <div className="flex flex-col">
              {importacoes.map((importacao) => (
                <Link
                  key={importacao.id}
                  href={`/importacoes/${importacao.id}`}
                  className="flex items-center gap-3.5 border-b border-line py-3 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-ink">
                      {importacao.nomeArquivo}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-ink-soft">
                      {ROTULO_STATUS[importacao.status] ?? importacao.status} ·{' '}
                      {importacao.totalImportadas} de {importacao.totalLinhas} linhas
                    </div>
                  </div>
                  {importacao.totalRevisao > 0 && (
                    <div className="text-[12px] text-ink-soft">
                      {importacao.totalRevisao} sem categoria
                    </div>
                  )}
                </Link>
              ))}
            </div>
          )}
        </Card>
      </section>
    </div>
  )
}
