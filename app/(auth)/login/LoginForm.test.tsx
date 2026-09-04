import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const signIn = vi.fn()
const push = vi.fn()

vi.mock('next-auth/react', () => ({
  signIn: (...args: unknown[]) => signIn(...args),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

import { LoginForm } from './LoginForm'

beforeEach(() => {
  vi.clearAllMocks()
  signIn.mockResolvedValue({ error: undefined })
})

function preencherEEntrar(email = 'rafael@exemplo.com', senha = 'senha-de-teste-123') {
  fireEvent.change(screen.getByPlaceholderText('seu@email.com'), {
    target: { value: email },
  })
  fireEvent.change(screen.getByPlaceholderText('Senha'), {
    target: { value: senha },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
}

describe('LoginForm', () => {
  // Os três testes abaixo travam a decisão de 2026-09-04. O design em
  // `Primeiro Acesso.dc.html` ainda mostra os três blocos, então quem
  // reimplementar a tela a partir do design vai tentar devolvê-los — é
  // aqui que isso é barrado.
  it('não oferece criar conta', () => {
    render(<LoginForm />)

    expect(screen.queryByRole('tab', { name: 'Criar conta' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Criar conta grátis' }),
    ).not.toBeInTheDocument()
  })

  it('não oferece Google nem Apple', () => {
    render(<LoginForm />)

    expect(screen.queryByRole('button', { name: /Google/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Apple/ })).not.toBeInTheDocument()
  })

  it('não mostra o divisor que separava os dois caminhos', () => {
    render(<LoginForm />)

    expect(screen.queryByText('ou com e-mail')).not.toBeInTheDocument()
  })

  it('entra com e-mail e senha', async () => {
    render(<LoginForm />)
    preencherEEntrar()

    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith('credentials', {
        email: 'rafael@exemplo.com',
        password: 'senha-de-teste-123',
        redirect: false,
      }),
    )
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'))
  })

  it('mostra o erro de credencial errada', async () => {
    signIn.mockResolvedValue({ error: 'CredentialsSignin' })
    render(<LoginForm />)
    preencherEEntrar('rafael@exemplo.com', 'senha-errada-123')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'E-mail ou senha incorretos.',
    )
    expect(push).not.toHaveBeenCalled()
  })

  it('mostra mensagem genérica quando o signIn explode', async () => {
    signIn.mockRejectedValue(new Error('rede caiu'))
    render(<LoginForm />)
    preencherEEntrar()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível concluir agora. Tente novamente.',
    )
  })
})
