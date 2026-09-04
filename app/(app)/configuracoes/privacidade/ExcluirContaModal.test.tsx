import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('./actions', () => ({ excluirConta: vi.fn() }))

import { excluirConta } from './actions'
import { ExcluirContaModal } from './ExcluirContaModal'

function abrir() {
  render(<ExcluirContaModal email="rafael@exemplo.com" />)
  fireEvent.click(screen.getByRole('button', { name: 'Excluir conta' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(excluirConta).mockResolvedValue({ ok: true })
})

describe('ExcluirContaModal', () => {
  it('começa fechado', () => {
    render(<ExcluirContaModal email="rafael@exemplo.com" />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('mantém a confirmação desabilitada enquanto o e-mail não confere', () => {
    abrir()

    const confirmar = screen.getByRole('button', { name: 'Excluir minha conta' })
    expect(confirmar).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Digite seu e-mail para confirmar'), {
      target: { value: 'rafael@' },
    })
    expect(confirmar).toBeDisabled()
  })

  it('habilita e envia quando o e-mail confere', async () => {
    abrir()

    fireEvent.change(screen.getByLabelText('Digite seu e-mail para confirmar'), {
      target: { value: 'rafael@exemplo.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }))

    await waitFor(() =>
      expect(excluirConta).toHaveBeenCalledWith('rafael@exemplo.com'),
    )
  })

  it('fecha ao cancelar sem chamar a ação', () => {
    abrir()

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(excluirConta).not.toHaveBeenCalled()
  })

  it('mostra o erro do servidor sem fechar', async () => {
    vi.mocked(excluirConta).mockResolvedValue({
      ok: false,
      error: 'Sessão expirada.',
    })
    abrir()

    fireEvent.change(screen.getByLabelText('Digite seu e-mail para confirmar'), {
      target: { value: 'rafael@exemplo.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Sessão expirada.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('impede o cancelamento enquanto a exclusão está em voo', async () => {
    // Promessa que não resolve: mantém a requisição em voo para inspecionar o
    // estado do modal no meio do envio.
    let concluir: (resultado: { ok: false; error: string }) => void = () => {}
    vi.mocked(excluirConta).mockReturnValueOnce(
      new Promise((resolve) => {
        concluir = resolve
      }),
    )

    render(<ExcluirContaModal email="rafael@exemplo.com" />)

    fireEvent.click(screen.getByRole('button', { name: 'Excluir conta' }))
    fireEvent.change(screen.getByLabelText('Digite seu e-mail para confirmar'), {
      target: { value: 'rafael@exemplo.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }))

    // Com a requisição em voo, nem cancelar nem reenviar são oferecidos.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled(),
    )
    expect(screen.getByRole('button', { name: 'Excluir minha conta' })).toBeDisabled()

    // Encerra a requisição para o teste não vazar promessa pendente.
    concluir({ ok: false, error: 'Sessão expirada.' })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Cancelar' })).not.toBeDisabled(),
    )
  })
})
