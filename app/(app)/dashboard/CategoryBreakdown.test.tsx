import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CategoryBreakdown } from './CategoryBreakdown'
import { CashFlow } from './CashFlow'
import { RecentTransactions } from './RecentTransactions'
import type { CategoryComparison } from '@/lib/finance/categoryStats'

function row(overrides: Partial<CategoryComparison> = {}): CategoryComparison {
  return {
    categoryId: overrides.categoryId ?? 'cat-1',
    amount: overrides.amount ?? 10_000,
    previousAmount: overrides.previousAmount ?? 8_000,
    deltaPct: overrides.deltaPct !== undefined ? overrides.deltaPct : 25,
    barPct: overrides.barPct ?? 100,
    previousMarkerPct: overrides.previousMarkerPct ?? 80,
    needsAttention: overrides.needsAttention ?? false,
  }
}

const NAMES = { 'cat-1': 'Alimentação' }
const COLORS = { 'cat-1': '#ff0000' }

describe('CategoryBreakdown', () => {
  it('mostra o estado vazio sem linhas', () => {
    render(<CategoryBreakdown rows={[]} categoryNames={{}} categoryColors={{}} currency="BRL" />)
    expect(screen.getByText('Nenhuma despesa neste mês')).toBeInTheDocument()
  })

  it('mostra nome, valor e variação da categoria', () => {
    render(
      <CategoryBreakdown rows={[row()]} categoryNames={NAMES} categoryColors={COLORS} currency="BRL" />,
    )

    expect(screen.getByText('Alimentação')).toBeInTheDocument()
    expect(screen.getByText('R$ 100,00')).toBeInTheDocument()
    expect(screen.getByText('+25%')).toBeInTheDocument()
  })

  it('mostra travessão quando não há mês anterior para comparar', () => {
    render(
      <CategoryBreakdown
        rows={[row({ deltaPct: null })]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('não colore a variação em verde quando o valor não mudou (delta zero)', () => {
    // Zero não é melhora: colorir de verde treinaria o usuário a ler "sem
    // mudança" como "bom sinal".
    render(
      <CategoryBreakdown
        rows={[row({ deltaPct: 0 })]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )
    const delta = screen.getByText('0%')
    expect(delta.className).not.toContain('text-success')
    expect(delta.className).not.toContain('text-danger')
  })

  it('mostra a tag de atenção quando a linha pede', () => {
    render(
      <CategoryBreakdown
        rows={[row({ needsAttention: true })]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )
    expect(screen.getByText('atenção')).toBeInTheDocument()
  })

  it('não mostra a tag de atenção quando a linha não pede', () => {
    render(
      <CategoryBreakdown rows={[row()]} categoryNames={NAMES} categoryColors={COLORS} currency="BRL" />,
    )
    expect(screen.queryByText('atenção')).not.toBeInTheDocument()
  })
})

describe('CashFlow', () => {
  it('mostra o estado vazio quando não há movimento', () => {
    render(<CashFlow weeks={[{ label: 'S1', income: 0, expenses: 0, net: 0 }]} currency="BRL" />)
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('desenha as barras quando há movimento', () => {
    const { container } = render(
      <CashFlow weeks={[{ label: 'S1', income: 10_000, expenses: 4_000, net: 6_000 }]} currency="BRL" />,
    )
    expect(container.querySelectorAll('rect').length).toBeGreaterThan(0)
  })
})

describe('RecentTransactions', () => {
  it('convida a lançar quando a lista está vazia', () => {
    render(<RecentTransactions transactions={[]} currency="BRL" />)
    expect(screen.getByText('Nenhuma transação ainda')).toBeInTheDocument()
  })

  it('lista as transações com descrição e valor', () => {
    render(
      <RecentTransactions
        currency="BRL"
        transactions={[
          {
            id: 't1',
            date: new Date('2026-07-20T00:00:00Z'),
            amount: 3_450,
            kind: 'DESPESA',
            categoryId: 'cat-1',
            description: 'Supermercado',
            categoryName: 'Alimentação',
            categoryColor: '#f00',
            accountName: 'Conta corrente',
            creditCardId: null,
          },
        ]}
      />,
    )

    expect(screen.getByText('Supermercado')).toBeInTheDocument()
    expect(screen.getByText('-R$ 34,50')).toBeInTheDocument()
  })
})
