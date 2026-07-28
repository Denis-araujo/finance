import { describe, it, expect } from 'vitest'
import { linearScale, linePoints, areaPath, barLayout } from './charts'

describe('linearScale', () => {
  it('mapeia o domínio na imagem', () => {
    const scale = linearScale([0, 100], [0, 200])
    expect(scale(0)).toBe(0)
    expect(scale(50)).toBe(100)
    expect(scale(100)).toBe(200)
  })

  it('inverte quando a imagem é decrescente, como o eixo y do SVG', () => {
    const scale = linearScale([0, 100], [200, 0])
    expect(scale(0)).toBe(200)
    expect(scale(100)).toBe(0)
  })

  it('devolve o início da imagem quando o domínio é degenerado', () => {
    // Série toda em zero: sem esta guarda seria divisão por zero → NaN.
    const scale = linearScale([0, 0], [200, 0])
    expect(scale(0)).toBe(200)
    expect(Number.isNaN(scale(5))).toBe(false)
  })
})

describe('linePoints', () => {
  it('devolve lista vazia sem valores', () => {
    expect(linePoints([], 100, 50)).toEqual([])
  })

  it('distribui os pontos igualmente na largura', () => {
    const points = linePoints([0, 5, 10], 100, 50)
    expect(points.map((p) => p.x)).toEqual([0, 50, 100])
  })

  it('põe o maior valor no topo e o menor na base', () => {
    const points = linePoints([0, 10], 100, 50)
    expect(points[0].y).toBe(50)
    expect(points[1].y).toBe(0)
  })

  it('não gera NaN com um único valor', () => {
    const points = linePoints([42], 100, 50)
    expect(points).toHaveLength(1)
    expect(Number.isNaN(points[0].x)).toBe(false)
    expect(Number.isNaN(points[0].y)).toBe(false)
  })

  it('não gera NaN quando todos os valores são zero', () => {
    const points = linePoints([0, 0, 0], 100, 50)
    expect(points.every((p) => !Number.isNaN(p.y))).toBe(true)
    expect(points.every((p) => p.y === 50)).toBe(true)
  })

  it('aceita um máximo externo, para duas séries dividirem a mesma escala', () => {
    // Sem isso, cada série seria escalada pelo próprio máximo e as duas
    // linhas ficariam visualmente incomparáveis no gráfico de comparação.
    const points = linePoints([50], 100, 50, 100)
    expect(points[0].y).toBe(25)
  })

  it('ignora o máximo externo quando ele é menor que o maior valor da série', () => {
    // Guarda contra a linha sair do viewBox por cima.
    const points = linePoints([100], 100, 50, 10)
    expect(points[0].y).toBe(0)
  })
})

describe('areaPath', () => {
  it('devolve string vazia sem pontos', () => {
    expect(areaPath([], 50)).toBe('')
  })

  it('fecha o caminho na linha de base', () => {
    const path = areaPath(
      [
        { x: 0, y: 10 },
        { x: 100, y: 0 },
      ],
      50,
    )
    expect(path).toBe('M0 10 L100 0 L100 50 L0 50 Z')
  })

  it('não contém NaN', () => {
    const path = areaPath([{ x: 0, y: 0 }], 50)
    expect(path).not.toContain('NaN')
  })
})

describe('barLayout', () => {
  it('devolve lista vazia sem séries', () => {
    expect(barLayout([], 100, 50)).toEqual([])
  })

  it('dá altura proporcional ao maior valor das duas séries', () => {
    const bars = barLayout(
      [
        { income: 100, expenses: 50 },
        { income: 0, expenses: 0 },
      ],
      100,
      50,
    )

    expect(bars[0].income.height).toBe(50)
    expect(bars[0].expenses.height).toBe(25)
    expect(bars[1].income.height).toBe(0)
  })

  it('ancora as barras na base do gráfico', () => {
    const bars = barLayout([{ income: 100, expenses: 100 }], 100, 50)
    expect(bars[0].income.y).toBe(0)
    expect(bars[0].income.y + bars[0].income.height).toBe(50)
  })

  it('não gera NaN quando tudo é zero', () => {
    const bars = barLayout([{ income: 0, expenses: 0 }], 100, 50)
    expect(Number.isNaN(bars[0].income.height)).toBe(false)
    expect(bars[0].income.height).toBe(0)
  })

  it('não sobrepõe as barras de receita e despesa do mesmo grupo', () => {
    const bars = barLayout([{ income: 10, expenses: 10 }], 90, 50)
    const income = bars[0].income
    const expenses = bars[0].expenses
    expect(income.x + income.width).toBeLessThanOrEqual(expenses.x)
  })
})
