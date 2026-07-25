import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { ThemeProvider, useTheme } from './ThemeProvider'

function Sonda() {
  const { theme, toggleTheme } = useTheme()
  return (
    <button onClick={toggleTheme} data-testid="sonda">
      {theme}
    </button>
  )
}

describe('ThemeProvider', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('começa no tema claro por padrão', () => {
    render(<ThemeProvider><Sonda /></ThemeProvider>)
    expect(screen.getByTestId('sonda')).toHaveTextContent('light')
  })

  it('alterna para escuro e marca o elemento raiz', () => {
    render(<ThemeProvider><Sonda /></ThemeProvider>)
    act(() => { screen.getByTestId('sonda').click() })

    expect(screen.getByTestId('sonda')).toHaveTextContent('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('persiste a escolha entre montagens', () => {
    const { unmount } = render(<ThemeProvider><Sonda /></ThemeProvider>)
    act(() => { screen.getByTestId('sonda').click() })
    unmount()

    render(<ThemeProvider><Sonda /></ThemeProvider>)
    expect(screen.getByTestId('sonda')).toHaveTextContent('dark')
  })
})
