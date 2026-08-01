import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CategoryLimits } from './CategoryLimits'
import type { Category } from '@/lib/db/categories'
import type { BudgetUsage } from '@/lib/finance/budgets'

function category(id: string, nome: string): Category {
  return {
    id,
    userId: 'user-1',
    nome,
    icone: '🍽️',
    cor: 'oklch(58% 0.16 25)',
    tipo: 'DESPESA',
    parentId: null,
  }
}

const CATEGORIES = [category('cat-1', 'Alimentação'), category('cat-2', 'Transporte')]

function usage(overrides: Partial<BudgetUsage> = {}): BudgetUsage {
  return {
    categoryId: overrides.categoryId ?? 'cat-1',
    limit: overrides.limit ?? 100_000,
    spent: overrides.spent ?? 40_000,
    usagePct: overrides.usagePct ?? 40,
    available: overrides.available ?? 60_000,
    exceeded: overrides.exceeded ?? false,
  }
}

const noop = () => {}

describe('CategoryLimits', () => {
  it('convida a definir o primeiro limite quando não há nenhum', () => {
    render(
      <CategoryLimits
        usages={[]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={noop}
        onAdd={noop}
      />,
    )

    expect(screen.getByText('Nenhum limite definido')).toBeInTheDocument()
  })

  it('mostra categoria, gasto e limite', () => {
    render(
      <CategoryLimits
        usages={[usage()]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={noop}
        onAdd={noop}
      />,
    )

    expect(screen.getByText('Alimentação')).toBeInTheDocument()
    expect(screen.getByText(/R\$ 400,00 de R\$ 1\.000,00/)).toBeInTheDocument()
  })

  it('sinaliza o estouro', () => {
    render(
      <CategoryLimits
        usages={[usage({ spent: 130_000, usagePct: 100, available: -30_000, exceeded: true })]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={noop}
        onAdd={noop}
      />,
    )

    expect(screen.getByText('estourou')).toBeInTheDocument()
  })

  it('chama onEdit com a categoria da linha', async () => {
    const onEdit = vi.fn()
    render(
      <CategoryLimits
        usages={[usage()]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={onEdit}
        onAdd={noop}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Editar limite de Alimentação' }))

    expect(onEdit).toHaveBeenCalledWith('cat-1')
  })

  it('ignora limite de categoria que não existe mais na lista', () => {
    render(
      <CategoryLimits
        usages={[usage({ categoryId: 'sumiu' })]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={noop}
        onAdd={noop}
      />,
    )

    expect(screen.getByText('Nenhum limite definido')).toBeInTheDocument()
  })
})
