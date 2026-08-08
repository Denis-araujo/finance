import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ThemeProvider } from '@/components/ui/ThemeProvider'
import { AparenciaCards } from './AparenciaCards'

function renderizar() {
  return render(
    <ThemeProvider>
      <AparenciaCards />
    </ThemeProvider>,
  )
}

describe('AparenciaCards', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('marca o tema atual com aria-pressed', () => {
    renderizar()

    expect(screen.getByRole('button', { name: 'Claro' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Escuro' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('escolhe o tema escuro', () => {
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Escuro' }))

    expect(screen.getByRole('button', { name: 'Escuro' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('clicar no tema já ativo não desliga nada', () => {
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Claro' }))

    expect(screen.getByRole('button', { name: 'Claro' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
