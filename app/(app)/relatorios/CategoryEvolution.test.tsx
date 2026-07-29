import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CategoryEvolution } from './CategoryEvolution'
import { CategorySpending } from './CategorySpending'
import { TopExpenses } from './TopExpenses'

const NAMES = { 'cat-1': 'Alimentação' }
const COLORS = { 'cat-1': '#f00' }

describe('CategoryEvolution', () => {
  it('mostra o estado vazio sem linhas', () => {
    render(<CategoryEvolution rows={[]} categoryNames={{}} categoryColors={{}} currency="BRL" />)
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('mostra as colunas de mês passado, este mês e variação', () => {
    render(
      <CategoryEvolution
        rows={[{ categoryId: 'cat-1', previous: 8_000, current: 10_000, deltaPct: 25 }]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )

    expect(screen.getByText('R$ 80,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 100,00')).toBeInTheDocument()
    expect(screen.getByText('+25%')).toBeInTheDocument()
  })

  it('mostra travessão quando não havia gasto no mês anterior', () => {
    render(
      <CategoryEvolution
        rows={[{ categoryId: 'cat-1', previous: 0, current: 10_000, deltaPct: null }]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('não colore a variação em verde quando o valor não mudou (delta zero)', () => {
    render(
      <CategoryEvolution
        rows={[{ categoryId: 'cat-1', previous: 10_000, current: 10_000, deltaPct: 0 }]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )
    const delta = screen.getByText('0%')
    expect(delta.className).not.toContain('text-success')
    expect(delta.className).not.toContain('text-danger')
  })
})

describe('CategorySpending', () => {
  it('mostra o estado vazio sem linhas', () => {
    render(<CategorySpending rows={[]} categoryNames={{}} categoryColors={{}} currency="BRL" />)
    expect(screen.getByText('Nenhuma despesa neste mês')).toBeInTheDocument()
  })

  it('lista categoria e valor', () => {
    render(
      <CategorySpending
        rows={[
          {
            categoryId: 'cat-1',
            amount: 10_000,
            previousAmount: 0,
            deltaPct: null,
            barPct: 100,
            previousMarkerPct: 0,
            needsAttention: false,
          },
        ]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )

    expect(screen.getByText('Alimentação')).toBeInTheDocument()
    expect(screen.getByText('R$ 100,00')).toBeInTheDocument()
  })
})

describe('TopExpenses', () => {
  it('mostra o estado vazio sem transações', () => {
    render(<TopExpenses transactions={[]} currency="BRL" />)
    expect(screen.getByText('Nenhuma despesa neste mês')).toBeInTheDocument()
  })

  it('lista descrição e valor da despesa', () => {
    render(
      <TopExpenses
        currency="BRL"
        transactions={[
          {
            id: 't1',
            date: new Date('2026-07-20T00:00:00Z'),
            amount: 25_000,
            kind: 'DESPESA',
            categoryId: 'cat-1',
            description: 'Passagem aérea',
            categoryName: 'Lazer',
            categoryColor: '#0f0',
            accountName: 'Conta corrente',
            creditCardId: null,
          },
        ]}
      />,
    )

    expect(screen.getByText('Passagem aérea')).toBeInTheDocument()
    expect(screen.getByText('R$ 250,00')).toBeInTheDocument()
  })
})
