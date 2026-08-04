import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { InsightItem } from './InsightItem'
import type { Insight } from '@/lib/copilot/types'

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'budget-sob-controle',
    surfaces: overrides.surfaces ?? ['norte'],
    tone: overrides.tone ?? 'positivo',
    text: overrides.text ?? 'Nenhum limite do mês passou de 80%.',
  }
}

describe('InsightItem', () => {
  it('mostra o texto do insight', () => {
    render(<InsightItem insight={insight({ text: 'Transporte passou do limite em R$ 150,00.' })} />)

    expect(screen.getByText('Transporte passou do limite em R$ 150,00.')).toBeInTheDocument()
  })

  it('dá cores diferentes a tons diferentes', () => {
    const { container: atencao } = render(<InsightItem insight={insight({ tone: 'atencao' })} />)
    const { container: positivo } = render(<InsightItem insight={insight({ tone: 'positivo' })} />)
    const { container: neutro } = render(<InsightItem insight={insight({ tone: 'neutro' })} />)

    const marcador = (root: HTMLElement) =>
      root.querySelector('[data-testid="insight-tone"]')?.className

    expect(marcador(atencao)).not.toBe(marcador(positivo))
    expect(marcador(atencao)).not.toBe(marcador(neutro))
    expect(marcador(neutro)).not.toBe(marcador(positivo))
  })

  it('expõe o tom para leitores de tela', () => {
    render(<InsightItem insight={insight({ tone: 'atencao', text: 'Cuidado.' })} />)

    expect(screen.getByRole('listitem')).toHaveAttribute('data-tone', 'atencao')
  })
})
