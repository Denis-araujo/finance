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

  it('não mostra o estado vazio quando a série de comparação tem dados, mesmo com a principal zerada', () => {
    // Cenário do toggle "comparar com mês anterior": dia 2 do mês, ainda sem
    // despesas este mês, mas o mês anterior tem dado real — o gráfico não
    // pode esconder essa comparação atrás do estado vazio.
    const { container } = renderChart({ values: [0, 0, 0], comparisonValues: [10, 20, 30] })
    expect(screen.queryByText('Sem dados neste período')).not.toBeInTheDocument()
    expect(container.querySelector('polyline')).toBeInTheDocument()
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

  it('usa escala compartilhada entre série principal e de comparação', () => {
    // Arranjo: série principal com valor 100, série de comparação com máximo 200
    // Esperado: o ponto da série principal (100) deve estar em y ≈ 100 (metade do gráfico)
    // se usar a escala compartilhada (teto = 200). Se usasse escala própria
    // (máximo = 100), estaria em y ≈ 0 (topo).
    const { container } = renderChart({ values: [100], comparisonValues: [50, 200] })

    const polylines = container.querySelectorAll('polyline')
    expect(polylines.length).toBe(2) // Linha principal + linha de comparação

    // Extrair coordenadas da série principal (primeira polyline, sem stroke-dasharray)
    const mainPolyline = container.querySelector('polyline:not([stroke-dasharray])')
    expect(mainPolyline).toBeDefined()

    const pointsStr = mainPolyline?.getAttribute('points')
    expect(pointsStr).toBeDefined()

    const points = pointsStr!.split(' ').map((p) => {
      const [x, y] = p.split(',')
      return { x: parseFloat(x), y: parseFloat(y) }
    })

    expect(points).toHaveLength(1)
    const mainSeriesY = points[0].y

    // Com escala compartilhada (teto = 200):
    // y = HEIGHT - (valor / teto) * HEIGHT = 200 - (100 / 200) * 200 = 100
    // Tolerância pequena para variações de cálculo
    expect(mainSeriesY).toBeGreaterThan(80)
    expect(mainSeriesY).toBeLessThan(120)

    // Se estivesse usando escala própria (máximo = 100), y seria próximo de 0
    // Esta asserção garantiria que NÃO está usando escala própria
    expect(mainSeriesY).not.toBeLessThan(50)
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
