import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('./actions', () => ({ salvarPerfil: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { salvarPerfil } from './actions'
import { PerfilForm } from './PerfilForm'
import type { PerfilData } from './actions'

const INICIAL: PerfilData = {
  nome: 'Rafael',
  pais: 'BR',
  objetivo: 'ORGANIZAR',
  recebeSalarioFixo: true,
  salarioAproximado: 'R$ 9.800,00',
  diaPagamento: 'Dia 5',
}

function renderizar(inicial: PerfilData = INICIAL) {
  return render(
    <PerfilForm email="rafael@exemplo.com" moeda="BRL" inicial={inicial} />,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(salvarPerfil).mockResolvedValue({ ok: true })
})

describe('PerfilForm', () => {
  it('mostra e-mail e moeda como texto, não como campo', () => {
    renderizar()

    expect(screen.getByText('rafael@exemplo.com')).toBeInTheDocument()
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Moeda base')).not.toBeInTheDocument()
  })

  it('envia os campos editados', async () => {
    renderizar()

    fireEvent.change(screen.getByLabelText('Nome completo'), {
      target: { value: 'Rafael Silva' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() =>
      expect(salvarPerfil).toHaveBeenCalledWith({
        nome: 'Rafael Silva',
        pais: 'BR',
        objetivo: 'ORGANIZAR',
        recebeSalarioFixo: true,
        salarioAproximado: 'R$ 9.800,00',
        diaPagamento: 'Dia 5',
      }),
    )
  })

  it('esconde salário e dia de pagamento ao desmarcar o salário fixo', () => {
    renderizar()

    expect(screen.getByLabelText('Salário aproximado')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Recebo um salário fixo'))

    expect(screen.queryByLabelText('Salário aproximado')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Dia de pagamento')).not.toBeInTheDocument()
  })

  it('mostra o erro do servidor', async () => {
    vi.mocked(salvarPerfil).mockResolvedValue({
      ok: false,
      error: 'Informe seu nome.',
    })
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Informe seu nome.')
  })

  it('confirma o salvamento', async () => {
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByText('Alterações salvas.')).toBeInTheDocument()
  })
})
