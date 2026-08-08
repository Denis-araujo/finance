import { Card, CardEyebrow } from '@/components/ui/Card'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { BlocoFuturo } from '@/components/layout/BlocoFuturo'
import { InsightItem } from '@/components/copilot/InsightItem'
import type { Insight } from '@/lib/copilot/types'

export function NorteView({
  insights,
  nomeUsuario,
  email,
}: {
  insights: Insight[]
  nomeUsuario: string
  email: string
}) {
  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Echo"
        subtitulo="Seu copiloto financeiro"
        nomeUsuario={nomeUsuario}
        email={email}
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>O que o Echo notou</CardEyebrow>
        <Card>
          {insights.length === 0 ? (
            <div className="text-[13px] text-ink-soft">
              O Echo ainda não tem dados suficientes para comentar suas finanças.
              Cadastre contas, transações e limites para começar.
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {insights.map((insight) => (
                <InsightItem key={insight.id} insight={insight} />
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section className="flex flex-col gap-3 pb-2.5">
        <CardEyebrow>Em construção</CardEyebrow>
        <BlocoFuturo
          titulo="Projeção de saldo"
          descricao="O Echo vai projetar seu saldo até o fim do mês, marcando salário e faturas."
        />
        <BlocoFuturo
          titulo="Simulador de cenários"
          descricao="Simule comprar, parcelar, reduzir, investir ou antecipar, e veja o impacto."
        />
        <BlocoFuturo
          titulo="Planos de ação"
          descricao="O Echo vai propor planos a partir do que encontrar nos seus dados."
        />
      </section>
    </div>
  )
}
