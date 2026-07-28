import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { ThemeProvider } from '@/components/ui/ThemeProvider'
import { ReportsView } from './ReportsView'

vi.mock('@/app/(app)/actions', () => ({ sair: vi.fn() }))

function monthly(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    month: new Date(Date.UTC(2026, index, 1)),
    expenses: (index + 1) * 1_000,
  }))
}

function renderView(props: Partial<ComponentProps<typeof ReportsView>> = {}) {
  return render(
    <ThemeProvider>
      <ReportsView
        nomeUsuario="Rafael"
        email="rafael@exemplo.com"
        currency="BRL"
        monthLabels={monthly(12).map((_, i) => `m${i + 1}`)}
        monthlySeries={monthly(12)}
        weeklySeries={[{ label: 'S1', income: 10_000, expenses: 4_000, net: 6_000 }]}
        dailySeries={{ current: [{ day: 1, cumulative: 1_000 }], previous: [{ day: 1, cumulative: 500 }] }}
        categoryComparison={[]}
        categoryEvolution={[]}
        topExpenses={[]}
        categoryNames={{}}
        categoryColors={{}}
        summary={{ income: 50_000, expenses: 20_000, savings: 30_000, expensesDeltaPct: -10 }}
        monthTitle="julho"
        daysInMonth={31}
        {...props}
      />
    </ThemeProvider>,
  )
}

describe('ReportsView — resumo do período', () => {
  it('mostra os quatro indicadores', () => {
    renderView()

    expect(screen.getByText('Receita total')).toBeInTheDocument()
    expect(screen.getByText('Despesas totais')).toBeInTheDocument()
    expect(screen.getByText('Economia do período')).toBeInTheDocument()
    expect(screen.getByText('Vs. período anterior')).toBeInTheDocument()
  })

  it('formata os valores em moeda', () => {
    renderView()
    expect(screen.getByText('R$ 500,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 200,00')).toBeInTheDocument()
  })

  it('mostra travessão quando não há período anterior', () => {
    renderView({ summary: { income: 0, expenses: 0, savings: 0, expensesDeltaPct: null } })
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})

describe('ReportsView — chips de período', () => {
  it('começa em 6 meses', () => {
    renderView()
    expect(screen.getByRole('button', { name: '6 meses' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('troca a seleção ao clicar em 3 meses', () => {
    renderView()

    fireEvent.click(screen.getByRole('button', { name: '3 meses' }))

    expect(screen.getByRole('button', { name: '3 meses' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '6 meses' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('o chip muda quantos meses o gráfico de tendência desenha', () => {
    const { container } = renderView()
    const pointsWith6 = container.querySelector('polyline')!.getAttribute('points')!.split(' ').length

    fireEvent.click(screen.getByRole('button', { name: '12 meses' }))

    const pointsWith12 = container.querySelector('polyline')!.getAttribute('points')!.split(' ').length
    expect(pointsWith12).toBeGreaterThan(pointsWith6)
  })
})

describe('ReportsView — comparação com o mês anterior', () => {
  it('começa desligada', () => {
    const { container } = renderView()
    expect(container.querySelector('polyline[stroke-dasharray]')).not.toBeInTheDocument()
  })

  it('liga a série tracejada ao acionar o toggle', () => {
    const { container } = renderView()

    fireEvent.click(screen.getByRole('button', { name: 'Comparar com mês anterior' }))

    expect(container.querySelector('polyline[stroke-dasharray]')).toBeInTheDocument()
  })
})
