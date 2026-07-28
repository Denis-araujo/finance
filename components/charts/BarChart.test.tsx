import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BarChart } from './BarChart'

function renderChart(props: Partial<React.ComponentProps<typeof BarChart>> = {}) {
  return render(
    <BarChart
      series={[
        { label: 'S1', income: 1000, expenses: 400 },
        { label: 'S2', income: 0, expenses: 800 },
      ]}
      formatValue={(v) => `R$ ${v}`}
      {...props}
    />,
  )
}

describe('BarChart', () => {
  it('mostra o estado vazio sem séries', () => {
    renderChart({ series: [] })
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('mostra o estado vazio quando tudo é zero', () => {
    renderChart({ series: [{ label: 'S1', income: 0, expenses: 0 }] })
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('desenha duas barras por grupo', () => {
    const { container } = renderChart()
    expect(container.querySelectorAll('rect')).toHaveLength(4)
  })

  it('mostra o rótulo de cada grupo', () => {
    renderChart()
    expect(screen.getByText('S1')).toBeInTheDocument()
    expect(screen.getByText('S2')).toBeInTheDocument()
  })

  it('não gera coordenadas NaN', () => {
    const { container } = renderChart()
    expect(container.innerHTML).not.toContain('NaN')
  })
})
