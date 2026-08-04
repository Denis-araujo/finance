import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EchoRecommendations } from './EchoRecommendations'
import type { Insight } from '@/lib/copilot/types'

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'goal-proxima',
    surfaces: overrides.surfaces ?? ['metas', 'norte'],
    tone: overrides.tone ?? 'positivo',
    text: overrides.text ?? 'Notebook é sua meta mais próxima: 90% concluída, faltam R$ 500,00.',
  }
}

describe('EchoRecommendations', () => {
  it('mostra todos os insights', () => {
    render(
      <EchoRecommendations
        insights={[
          insight({ id: 'a', text: 'Primeiro.' }),
          insight({ id: 'b', text: 'Segundo.' }),
        ]}
      />,
    )

    expect(screen.getByText('Primeiro.')).toBeInTheDocument()
    expect(screen.getByText('Segundo.')).toBeInTheDocument()
  })

  it('mostra estado vazio sem insights', () => {
    render(<EchoRecommendations insights={[]} />)

    expect(screen.getByText(/nada a comentar sobre suas metas/i)).toBeInTheDocument()
  })

  it('não é mais um placeholder desabilitado', () => {
    render(<EchoRecommendations insights={[insight()]} />)

    expect(screen.queryByText('em breve')).not.toBeInTheDocument()
  })
})
