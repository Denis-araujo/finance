import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AreaChart } from './AreaChart'

function renderChart(props: Partial<React.ComponentProps<typeof AreaChart>> = {}) {
  return render(
    <AreaChart
      values={[100, 300, 200]}
      formatValue={(v) => `R$ ${v}`}
      pointLabel={(i) => `Dia ${i + 1}`}
      axisLabels={{ left: '01/07', right: '03/07' }}
      {...props}
    />,
  )
}

describe('AreaChart', () => {
  it('mostra o estado vazio quando não há valores', () => {
    renderChart({ values: [] })
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('mostra o estado vazio quando todos os valores são zero', () => {
    renderChart({ values: [0, 0, 0] })
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('desenha a linha e a área quando há dados', () => {
    const { container } = renderChart()
    expect(container.querySelector('polyline')).toBeInTheDocument()
    expect(container.querySelector('path')).toBeInTheDocument()
  })

  it('não gera coordenadas NaN', () => {
    const { container } = renderChart({ values: [5] })
    expect(container.innerHTML).not.toContain('NaN')
  })

  it('desenha a série de comparação tracejada quando recebida', () => {
    const { container } = renderChart({ comparisonValues: [50, 100, 150] })
    const dashed = container.querySelector('polyline[stroke-dasharray]')
    expect(dashed).toBeInTheDocument()
  })

  it('não desenha comparação quando não recebe a série', () => {
    const { container } = renderChart()
    expect(container.querySelector('polyline[stroke-dasharray]')).not.toBeInTheDocument()
  })

  it('mostra os rótulos do eixo', () => {
    renderChart()
    expect(screen.getByText('01/07')).toBeInTheDocument()
    expect(screen.getByText('03/07')).toBeInTheDocument()
  })

  it('mostra o tooltip ao passar o mouse quando é interativo', () => {
    const { container } = renderChart({ interactive: true })
    const targets = container.querySelectorAll('circle[data-hover-target]')

    fireEvent.mouseEnter(targets[1])

    expect(screen.getByText('Dia 2')).toBeInTheDocument()
    expect(screen.getByText('R$ 300')).toBeInTheDocument()
  })

  it('não cria alvos de hover quando não é interativo', () => {
    const { container } = renderChart()
    expect(container.querySelectorAll('circle[data-hover-target]')).toHaveLength(0)
  })
})
