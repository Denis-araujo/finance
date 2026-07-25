import { auth } from '@/lib/auth'
import { listAccounts } from '@/lib/db/accounts'
import { listTransactions } from '@/lib/db/transactions'
import { getProfile } from '@/lib/db/profile'
import { formatMoney } from '@/lib/finance/money'
import { computeTotals, isSameMonth } from '@/lib/finance/transactions'
import { Card, CardEyebrow } from '@/components/ui/Card'

export default async function ContasPage() {
  const userId = (await auth())!.user!.id!

  const [contas, transacoes, perfil] = await Promise.all([
    listAccounts(userId),
    listTransactions(userId),
    getProfile(userId),
  ])

  const moedaBase = perfil!.moedaBase
  // "Hoje" normalizado à meia-noite UTC, consistente com como as datas de
  // transação são gravadas — ver comentário em lib/finance/transactions.ts.
  const hoje = new Date(new Date().toISOString().slice(0, 10))
  const totaisDoMes = computeTotals(transacoes.filter((t) => isSameMonth(t.data, hoje)))
  const saldoConsolidado = contas.reduce((soma, conta) => soma + conta.saldoAtual, 0)

  return (
    <div className="flex flex-col gap-7">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">Contas</h1>
          <p className="mt-0.5 text-sm text-ink-soft">
            Visão consolidada de onde seu dinheiro está
          </p>
        </div>
        <button
          type="button"
          disabled
          title="Em breve"
          className="cursor-not-allowed rounded-control border border-line px-4.5 py-2.5 text-[13.5px] font-semibold text-ink-faint opacity-50"
        >
          + Conectar conta
        </button>
      </header>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Resumo financeiro</CardEyebrow>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4.5">
          <Card>
            <div className="mb-2 text-[12.5px] font-medium text-ink-soft">Saldo consolidado</div>
            <div className="text-[22px] font-bold tracking-[-0.01em] tabular-nums text-ink-strong">
              {formatMoney(saldoConsolidado, moedaBase)}
            </div>
          </Card>
          <Card>
            <div className="mb-2 text-[12.5px] font-medium text-ink-soft">Entradas do mês</div>
            <div className="text-[22px] font-bold tracking-[-0.01em] tabular-nums text-ink-strong">
              {formatMoney(totaisDoMes.totalIn, moedaBase)}
            </div>
          </Card>
          <Card>
            <div className="mb-2 text-[12.5px] font-medium text-ink-soft">Saídas do mês</div>
            <div className="text-[22px] font-bold tracking-[-0.01em] tabular-nums text-ink-strong">
              {formatMoney(totaisDoMes.totalOut, moedaBase)}
            </div>
          </Card>
          <Card>
            <div className="mb-2 text-[12.5px] font-medium text-ink-soft">Contas ativas</div>
            <div className="text-[22px] font-bold tracking-[-0.01em] text-ink-strong">
              {contas.length}
            </div>
          </Card>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Suas contas</CardEyebrow>
        <Card className="p-6">
          {contas.length === 0 ? (
            <p className="text-sm text-ink-soft">Nenhuma conta cadastrada ainda.</p>
          ) : (
            <div className="flex flex-col">
              {contas.map((conta) => (
                <div
                  key={conta.id}
                  className="flex items-center gap-3.5 border-b border-line py-3 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-ink">{conta.nome}</div>
                    <div className="mt-0.5 text-[11.5px] text-ink-soft">
                      {conta.tipo} · {conta.instituicao ?? 'Sem instituição'}
                    </div>
                  </div>
                  <div className="text-[15px] font-bold tabular-nums text-ink-strong">
                    {formatMoney(conta.saldoAtual, conta.moeda)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>
    </div>
  )
}
