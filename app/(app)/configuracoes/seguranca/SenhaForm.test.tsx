import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('./actions', () => ({ alterarSenha: vi.fn() }))

import { alterarSenha } from './actions'
import { SenhaForm } from './SenhaForm'

function preencher(atual: string, nova: string, confirmacao: string) {
  fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: atual } })
  fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: nova } })
  fireEvent.change(screen.getByLabelText('Confirmar nova senha'), {
    target: { value: confirmacao },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(alterarSenha).mockResolvedValue({ ok: true })
})

describe('SenhaForm', () => {
  it('envia as três senhas', async () => {
    render(<SenhaForm />)

    preencher('senha-antiga-123', 'senha-nova-4567', 'senha-nova-4567')
    fireEvent.click(screen.getByRole('button', { name: 'Alterar senha' }))

    await waitFor(() =>
      expect(alterarSenha).toHaveBeenCalledWith({
        senhaAtual: 'senha-antiga-123',
        novaSenha: 'senha-nova-4567',
        confirmacao: 'senha-nova-4567',
      }),
    )
  })

  it('mostra o erro do servidor', async () => {
    vi.mocked(alterarSenha).mockResolvedValue({
      ok: false,
      error: 'Senha atual incorreta.',
    })
    render(<SenhaForm />)

    preencher('chute', 'senha-nova-4567', 'senha-nova-4567')
    fireEvent.click(screen.getByRole('button', { name: 'Alterar senha' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Senha atual incorreta.')
  })

  it('limpa os campos depois de trocar', async () => {
    render(<SenhaForm />)

    preencher('senha-antiga-123', 'senha-nova-4567', 'senha-nova-4567')
    fireEvent.click(screen.getByRole('button', { name: 'Alterar senha' }))

    // Senha em campo de formulário depois do sucesso é resíduo — some.
    await waitFor(() =>
      expect(screen.getByLabelText('Senha atual')).toHaveValue(''),
    )
    expect(screen.getByLabelText('Nova senha')).toHaveValue('')
    expect(screen.getByLabelText('Confirmar nova senha')).toHaveValue('')
    expect(await screen.findByText('Senha alterada.')).toBeInTheDocument()
  })
})
