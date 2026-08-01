import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BudgetCard } from './BudgetCard'
import type { BudgetTotals } from '@/lib/finance/budgets'

function totals(overrides: Partial<BudgetTotals> = {}): BudgetTotals {
  return {
    limit: overrides.limit ?? 200_000,
    spent: overrides.spent ?? 80_000,
    available: overrides.available ?? 120_000,
    usagePct: overrides.usagePct ?? 40,
    exceeded: overrides.exceeded ?? false,
  }
}

describe('BudgetCard', () => {
  it('convida a definir um limite quando não há nenhum', () => {
    render(
      <BudgetCard
        totals={totals({ limit: 0, spent: 0, available: 0, usagePct: 0 })}
        currency="BRL"
        hasLimits={false}
      />,
    )

    expect(screen.getByRole('link', { name: /definir um limite/i })).toHaveAttribute(
      'href',
      '/metas',
    )
    expect(screen.queryByText('em breve')).not.toBeInTheDocument()
  })

  it('mostra gasto, disponível e limite', () => {
    render(<BudgetCard totals={totals()} currency="BRL" hasLimits />)

    expect(screen.getByText('Orçamento do mês')).toBeInTheDocument()
    expect(screen.getByText('R$ 800,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 1.200,00')).toBeInTheDocument()
    expect(screen.getByText('de R$ 2.000,00')).toBeInTheDocument()
    expect(screen.getByText(/40% usado/)).toBeInTheDocument()
  })

  it('sinaliza o estouro', () => {
    render(
      <BudgetCard
        totals={totals({ spent: 260_000, available: -60_000, usagePct: 100, exceeded: true })}
        currency="BRL"
        hasLimits
      />,
    )

    expect(screen.getByText(/R\$ 600,00 acima do limite/)).toBeInTheDocument()
    expect(screen.getByTestId('budget-bar')).toHaveStyle({ width: '100%' })
  })
})
