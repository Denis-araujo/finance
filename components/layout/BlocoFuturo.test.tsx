import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BlocoFuturo } from './BlocoFuturo'

describe('BlocoFuturo', () => {
  it('marca o grupo como desabilitado e mostra o selo', () => {
    render(
      <BlocoFuturo titulo="Notificações" descricao="Alertas por e-mail e push." />,
    )

    const grupo = screen.getByRole('group', { name: 'Notificações' })
    expect(grupo).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('em breve')).toBeInTheDocument()
    expect(screen.getByText('Alertas por e-mail e push.')).toBeInTheDocument()
  })
})
