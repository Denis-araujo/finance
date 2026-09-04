import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { ThemeProvider, useTheme } from './ThemeProvider'

function Sonda() {
  const { theme, setTheme, toggleTheme } = useTheme()
  return (
    <>
      <button onClick={toggleTheme} data-testid="sonda">
        {theme}
      </button>
      <button onClick={() => setTheme('dark')} data-testid="por-escuro" />
      <button onClick={() => setTheme('light')} data-testid="por-claro" />
    </>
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

  it('setTheme escolhe um tema direto, sem depender do atual', () => {
    render(<ThemeProvider><Sonda /></ThemeProvider>)

    act(() => { screen.getByTestId('por-escuro').click() })
    expect(screen.getByTestId('sonda')).toHaveTextContent('dark')

    // Escolher o mesmo tema de novo é idempotente — os cartões da tela de
    // Aparência chamam setTheme mesmo quando o tema já é aquele.
    act(() => { screen.getByTestId('por-escuro').click() })
    expect(screen.getByTestId('sonda')).toHaveTextContent('dark')
  })

  it('setTheme volta para claro', () => {
    render(<ThemeProvider><Sonda /></ThemeProvider>)

    act(() => { screen.getByTestId('por-escuro').click() })
    act(() => { screen.getByTestId('por-claro').click() })

    expect(screen.getByTestId('sonda')).toHaveTextContent('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })
})
