import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { UpcomingInstallments } from './UpcomingInstallments'
import { EchoInsightsPanel } from './EchoInsightsPanel'
import type { UpcomingInstallment } from '@/lib/finance/installments'

function row(overrides: Partial<UpcomingInstallment> = {}): UpcomingInstallment {
  return {
    id: overrides.id ?? 'inst-1',
    description: overrides.description ?? 'Shopee Webcontinental',
    creditCardId: overrides.creditCardId ?? 'card-1',
    nextNumber: overrides.nextNumber ?? 3,
    totalCount: overrides.totalCount ?? 5,
    remainingCount: overrides.remainingCount ?? 3,
    remainingAmount: overrides.remainingAmount ?? 30_000,
    installmentAmount: overrides.installmentAmount ?? 10_000,
  }
}

const NAMES = { 'card-1': 'Cartão Nubank' }

describe('UpcomingInstallments', () => {
  it('mostra o estado vazio sem parcelamentos', () => {
    render(<UpcomingInstallments items={[]} cardNames={{}} currency="BRL" />)
    expect(screen.getByText('Nenhuma compra parcelada')).toBeInTheDocument()
  })

  it('mostra descrição, cartão, progresso e valor da parcela', () => {
    render(<UpcomingInstallments items={[row()]} cardNames={NAMES} currency="BRL" />)

    expect(screen.getByText('Shopee Webcontinental')).toBeInTheDocument()
    expect(screen.getByText(/Cartão Nubank/)).toBeInTheDocument()
    expect(screen.getByText(/parcela 3\/5/)).toBeInTheDocument()
    expect(screen.getByText('R$ 100,00')).toBeInTheDocument()
  })

  it('mostra quanto ainda falta', () => {
    render(<UpcomingInstallments items={[row({ remainingAmount: 30_000 })]} cardNames={NAMES} currency="BRL" />)
    expect(screen.getByText(/restam R\$ 300,00/)).toBeInTheDocument()
  })

  it('cai para um rótulo genérico quando o cartão não é conhecido', () => {
    render(<UpcomingInstallments items={[row({ creditCardId: 'sumiu' })]} cardNames={{}} currency="BRL" />)
    expect(screen.getByText(/Cartão/)).toBeInTheDocument()
  })
})

describe('EchoInsightsPanel', () => {
  it('renderiza desabilitado, com aviso de em breve', () => {
    render(<EchoInsightsPanel />)

    expect(screen.getByText('Echo')).toBeInTheDocument()
    expect(screen.getByText(/em breve/)).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Echo' })).toHaveAttribute('aria-disabled', 'true')
  })
})
