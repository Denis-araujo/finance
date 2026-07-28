import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ExportCard } from './ExportCard'

describe('ExportCard', () => {
  it('oferece o download do CSV apontando para o endpoint', () => {
    render(<ExportCard />)

    const link = screen.getByRole('link', { name: 'Exportar CSV' })
    expect(link).toHaveAttribute('href', '/api/relatorios/export')
  })

  it('mostra o botão de PDF desabilitado, com aviso de em breve', () => {
    render(<ExportCard />)

    const pdf = screen.getByRole('button', { name: /Exportar PDF/ })
    expect(pdf).toBeDisabled()
    // Regex porque o texto renderizado é "(em breve)", entre parênteses.
    expect(screen.getByText(/em breve/)).toBeInTheDocument()
  })
})
