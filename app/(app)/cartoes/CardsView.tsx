'use client'

import { useState } from 'react'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { Button } from '@/components/ui/Button'
import { Card, CardEyebrow } from '@/components/ui/Card'
import type { Currency } from '@/lib/finance/money'
import type { CardSummary, CardsOverview } from '@/lib/finance/creditCards'
import type { UpcomingInstallment } from '@/lib/finance/installments'
import type { CreditCardRow } from '@/lib/db/creditCards'
import type { ContaComCartoes } from '@/lib/db/accounts'
import type { Insight } from '@/lib/copilot/types'
import { CardsSummary } from './CardsSummary'
import { CreditCardItem } from './CreditCardItem'
import { UpcomingInstallments } from './UpcomingInstallments'
import { EchoInsightsPanel } from './EchoInsightsPanel'
import { NewCardModal } from './NewCardModal'

export function CardsView({
  nomeUsuario,
  email,
  currency,
  today,
  cards,
  summaries,
  overview,
  nextDueCardName,
  installments,
  cardNames,
  accounts,
  insights,
}: {
  nomeUsuario: string
  email: string
  currency: Currency
  today: Date
  cards: CreditCardRow[]
  summaries: Record<string, CardSummary>
  overview: CardsOverview
  nextDueCardName: string | null
  installments: UpcomingInstallment[]
  cardNames: Record<string, string>
  accounts: ContaComCartoes[]
  insights: Insight[]
}) {
  const [newCardModalOpen, setNewCardModalOpen] = useState(false)

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Cartões"
        subtitulo="Visão consolidada de todos os seus cartões de crédito"
        nomeUsuario={nomeUsuario}
        email={email}
        acoes={
          <Button variant="secondary" onClick={() => setNewCardModalOpen(true)}>
            + Adicionar cartão
          </Button>
        }
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>Resumo geral</CardEyebrow>
        <CardsSummary
          overview={overview}
          nextDueCardName={nextDueCardName}
          currency={currency}
          today={today}
        />
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Seus cartões</CardEyebrow>
        {cards.length === 0 ? (
          <Card>
            <div className="py-8 text-center">
              <div className="text-[15px] font-semibold text-ink">Nenhum cartão ainda</div>
              <div className="mt-1.5 text-[13px] text-ink-soft">
                Adicione um cartão para acompanhar fatura, limite e parcelas.
              </div>
              <div className="mt-4 flex justify-center">
                <Button onClick={() => setNewCardModalOpen(true)}>Adicionar cartão</Button>
              </div>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-4.5">
            {cards.map((card) => (
              <CreditCardItem
                key={card.id}
                card={card}
                summary={summaries[card.id]}
                currency={currency}
                today={today}
              />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3 pb-2.5">
        <CardEyebrow>Parcelas e insights</CardEyebrow>
        <div className="grid grid-cols-1 gap-4.5 lg:grid-cols-2">
          <UpcomingInstallments items={installments} cardNames={cardNames} currency={currency} />
          <EchoInsightsPanel insights={insights} />
        </div>
      </section>

      <NewCardModal
        open={newCardModalOpen}
        onClose={() => setNewCardModalOpen(false)}
        accounts={accounts}
        currency={currency}
      />
    </div>
  )
}
