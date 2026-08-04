import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EchoInsightsPanel } from './EchoInsightsPanel'
import type { Insight } from '@/lib/copilot/types'

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'card-folga',
    surfaces: overrides.surfaces ?? ['cartoes', 'norte'],
    tone: overrides.tone ?? 'neutro',
    text: overrides.text ?? 'Itaú é o cartão com mais limite disponível: R$ 7.000,00.',
  }
}

describe('EchoInsightsPanel', () => {
  // Diferente do Dashboard: aqui a lista inteira aparece.
  it('mostra todos os insights', () => {
    render(
      <EchoInsightsPanel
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
    render(<EchoInsightsPanel insights={[]} />)

    expect(screen.getByText(/nada a comentar sobre seus cartões/i)).toBeInTheDocument()
  })

  it('não é mais um placeholder desabilitado', () => {
    render(<EchoInsightsPanel insights={[insight()]} />)

    expect(screen.queryByText('em breve')).not.toBeInTheDocument()
  })
})
