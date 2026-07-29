import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CreditCardItem } from './CreditCardItem'
import { CardsSummary } from './CardsSummary'
import { computeCardSummary } from '@/lib/finance/creditCards'
import type { CreditCardRow } from '@/lib/db/creditCards'

const TODAY = new Date('2026-07-10T00:00:00Z')

function cardRow(overrides: Partial<CreditCardRow> = {}): CreditCardRow {
  return {
    id: overrides.id ?? 'card-1',
    name: overrides.name ?? 'Cartão Nubank',
    brand: overrides.brand !== undefined ? overrides.brand : 'Mastercard',
    accountId: overrides.accountId ?? 'acc-1',
    accountName: overrides.accountName ?? 'Conta corrente',
    limit: overrides.limit ?? 100_000,
    closingDay: overrides.closingDay ?? 20,
    dueDay: overrides.dueDay ?? 27,
  }
}

function summaryFor(row: CreditCardRow, amount: number) {
  return computeCardSummary(
    { id: row.id, name: row.name, limit: row.limit, closingDay: row.closingDay, dueDay: row.dueDay },
    amount === 0
      ? []
      : [{ creditCardId: row.id, date: new Date('2026-07-05T00:00:00Z'), amount, kind: 'DESPESA' as const }],
    TODAY,
  )
}

describe('CreditCardItem', () => {
  it('mostra nome do cartão, conta vinculada e valor da fatura', () => {
    const row = cardRow()
    render(<CreditCardItem card={row} summary={summaryFor(row, 25_000)} currency="BRL" today={TODAY} />)

    expect(screen.getByText('Cartão Nubank')).toBeInTheDocument()
    expect(screen.getByText(/Conta corrente/)).toBeInTheDocument()
    expect(screen.getByText('R$ 250,00')).toBeInTheDocument()
  })

  it('mostra o percentual de uso e o disponível', () => {
    const row = cardRow({ limit: 100_000 })
    render(<CreditCardItem card={row} summary={summaryFor(row, 25_000)} currency="BRL" today={TODAY} />)

    expect(screen.getByText(/25% do limite/)).toBeInTheDocument()
    expect(screen.getByText(/R\$ 750,00/)).toBeInTheDocument()
  })

  it('mostra a tag de atenção quando o uso passa do limiar', () => {
    const row = cardRow({ limit: 100_000 })
    render(<CreditCardItem card={row} summary={summaryFor(row, 85_000)} currency="BRL" today={TODAY} />)

    expect(screen.getByText('atenção')).toBeInTheDocument()
  })

  it('não mostra a tag de atenção com uso baixo', () => {
    const row = cardRow({ limit: 100_000 })
    render(<CreditCardItem card={row} summary={summaryFor(row, 10_000)} currency="BRL" today={TODAY} />)

    expect(screen.queryByText('atenção')).not.toBeInTheDocument()
  })

  it('mostra em quantos dias vence', () => {
    const row = cardRow({ closingDay: 20, dueDay: 27 })
    render(<CreditCardItem card={row} summary={summaryFor(row, 0)} currency="BRL" today={TODAY} />)

    // Hoje é 10/jul e vence 27/jul: faltam 17 dias.
    expect(screen.getByText(/17 dias/)).toBeInTheDocument()
  })

  it('não estoura a barra quando o uso passa de 100%', () => {
    const row = cardRow({ limit: 10_000 })
    const { container } = render(
      <CreditCardItem card={row} summary={summaryFor(row, 30_000)} currency="BRL" today={TODAY} />,
    )

    const bar = container.querySelector('[data-testid="limit-bar"]') as HTMLElement
    expect(bar.style.width).toBe('100%')
  })
})

describe('CardsSummary', () => {
  it('mostra os quatro indicadores', () => {
    render(
      <CardsSummary
        overview={{
          totalInvoices: 80_000,
          totalAvailable: 220_000,
          totalCommitted: 45_000,
          nextDue: { cardId: 'card-1', dueOn: new Date('2026-07-27T00:00:00Z') },
        }}
        nextDueCardName="Cartão Nubank"
        currency="BRL"
        today={TODAY}
      />,
    )

    expect(screen.getByText('Total das faturas')).toBeInTheDocument()
    expect(screen.getByText('Limite disponível total')).toBeInTheDocument()
    expect(screen.getByText('Próximo vencimento')).toBeInTheDocument()
    expect(screen.getByText('Comprometido em parcelas')).toBeInTheDocument()
    expect(screen.getByText('R$ 800,00')).toBeInTheDocument()
  })

  it('mostra travessão quando não há vencimento', () => {
    render(
      <CardsSummary
        overview={{ totalInvoices: 0, totalAvailable: 0, totalCommitted: 0, nextDue: null }}
        nextDueCardName={null}
        currency="BRL"
        today={TODAY}
      />,
    )

    expect(screen.getByText('—')).toBeInTheDocument()
  })
})
