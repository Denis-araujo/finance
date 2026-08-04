import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EchoPanel } from './EchoPanel'
import type { Insight } from '@/lib/copilot/types'

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'saldo-do-mes',
    surfaces: overrides.surfaces ?? ['dashboard', 'norte'],
    tone: overrides.tone ?? 'positivo',
    text: overrides.text ?? 'Este mês sobrou R$ 4.000,00.',
  }
}

describe('EchoPanel', () => {
  it('mostra o insight', () => {
    render(<EchoPanel insights={[insight({ text: 'Este mês sobrou R$ 4.000,00.' })]} />)

    expect(screen.getByText('Este mês sobrou R$ 4.000,00.')).toBeInTheDocument()
  })

  // O design faz insights.slice(0, 1): o Dashboard mostra um só.
  it('mostra apenas o primeiro insight', () => {
    render(
      <EchoPanel
        insights={[
          insight({ id: 'a', text: 'Primeiro.' }),
          insight({ id: 'b', text: 'Segundo.' }),
        ]}
      />,
    )

    expect(screen.getByText('Primeiro.')).toBeInTheDocument()
    expect(screen.queryByText('Segundo.')).not.toBeInTheDocument()
  })

  it('mostra estado vazio sem insights', () => {
    render(<EchoPanel insights={[]} />)

    expect(screen.getByText(/nada a comentar sobre seus gastos/i)).toBeInTheDocument()
  })

  it('não é mais um placeholder desabilitado', () => {
    render(<EchoPanel insights={[insight()]} />)

    expect(screen.queryByText('em breve')).not.toBeInTheDocument()
  })
})
