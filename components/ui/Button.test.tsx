import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Button } from './Button'

describe('Button', () => {
  it('renderiza o texto', () => {
    render(<Button>Entrar</Button>)
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('dispara onClick', () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Clique</Button>)
    screen.getByRole('button').click()
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('não dispara onClick quando desabilitado', () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick} disabled>Clique</Button>)
    screen.getByRole('button').click()
    expect(onClick).not.toHaveBeenCalled()
  })

  it('tem type="button" por padrão para não submeter formulários sem querer', () => {
    render(<Button>Ação</Button>)
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button')
  })
})
