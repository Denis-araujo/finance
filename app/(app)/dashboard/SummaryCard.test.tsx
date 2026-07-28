import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SummaryCard } from './SummaryCard'
import { BudgetCard } from './BudgetCard'
import { EchoPanel } from './EchoPanel'

describe('SummaryCard', () => {
  it('mostra título e valor formatado', () => {
    render(<SummaryCard title="Patrimônio total" value={150_000} currency="BRL" breakdown={[]} />)

    expect(screen.getByText('Patrimônio total')).toBeInTheDocument()
    expect(screen.getByText('R$ 1.500,00')).toBeInTheDocument()
  })

  it('mostra o detalhamento quando existe', () => {
    render(
      <SummaryCard
        title="Saldo disponível"
        value={140_000}
        currency="BRL"
        breakdown={[
          { label: 'Nubank', amount: 100_000 },
          { label: 'Itaú', amount: 40_000 },
        ]}
      />,
    )

    expect(screen.getByText('Nubank')).toBeInTheDocument()
    expect(screen.getByText('Itaú')).toBeInTheDocument()
  })

  it('convida a cadastrar conta quando está zerado e sem detalhamento', () => {
    render(<SummaryCard title="Patrimônio total" value={0} currency="BRL" breakdown={[]} />)
    expect(screen.getByText('Cadastre uma conta para ver seu patrimônio')).toBeInTheDocument()
  })
})

describe('BudgetCard', () => {
  it('renderiza desabilitado, com aviso de em breve', () => {
    render(<BudgetCard />)

    expect(screen.getByText('Orçamento do mês')).toBeInTheDocument()
    expect(screen.getByText('em breve')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Orçamento do mês' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})

describe('EchoPanel', () => {
  it('renderiza desabilitado, com aviso de em breve', () => {
    render(<EchoPanel />)

    expect(screen.getByText('Echo')).toBeInTheDocument()
    expect(screen.getByText('em breve')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Echo' })).toHaveAttribute('aria-disabled', 'true')
  })
})
