import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { NewCardModal } from './NewCardModal'
import { addCreditCard } from './actions'

vi.mock('./actions', () => ({ addCreditCard: vi.fn().mockResolvedValue({ ok: true }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

function account(overrides: Partial<ContaComCartoes> = {}): ContaComCartoes {
  return {
    id: 'acc-1',
    userId: 'u1',
    nome: 'Conta corrente',
    instituicao: 'Nubank',
    tipo: 'CORRENTE',
    moeda: 'BRL',
    saldoAtual: 100_000,
    arquivada: false,
    criadoEm: new Date(),
    creditCards: [],
    ...overrides,
  } as ContaComCartoes
}

function renderModal(props: Partial<ComponentProps<typeof NewCardModal>> = {}) {
  return render(
    <NewCardModal
      open
      onClose={() => {}}
      accounts={[account()]}
      currency="BRL"
      {...props}
    />,
  )
}

beforeEach(() => {
  vi.mocked(addCreditCard).mockClear()
  vi.mocked(addCreditCard).mockResolvedValue({ ok: true })
})

describe('NewCardModal', () => {
  it('não renderiza nada quando fechado', () => {
    renderModal({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('exige um nome', async () => {
    renderModal()

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    expect(await screen.findByText('Informe um nome para o cartão.')).toBeInTheDocument()
    expect(addCreditCard).not.toHaveBeenCalled()
  })

  it('exige um limite maior que zero', async () => {
    renderModal()

    fireEvent.change(screen.getByPlaceholderText('Ex: Cartão Nubank'), {
      target: { value: 'Meu cartão' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    expect(await screen.findByText('Informe um limite maior que zero.')).toBeInTheDocument()
    expect(addCreditCard).not.toHaveBeenCalled()
  })

  it('envia os dados preenchidos', async () => {
    renderModal()

    fireEvent.change(screen.getByPlaceholderText('Ex: Cartão Nubank'), {
      target: { value: 'Meu cartão' },
    })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '5000,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() => expect(addCreditCard).toHaveBeenCalledTimes(1))

    expect(vi.mocked(addCreditCard).mock.calls[0][0]).toMatchObject({
      name: 'Meu cartão',
      limit: '5000,00',
      accountId: 'acc-1',
    })
  })

  it('mostra o erro devolvido pela ação', async () => {
    vi.mocked(addCreditCard).mockResolvedValue({ ok: false, error: 'Conta não encontrada.' })
    renderModal()

    fireEvent.change(screen.getByPlaceholderText('Ex: Cartão Nubank'), {
      target: { value: 'Meu cartão' },
    })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '100,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    expect(await screen.findByText('Conta não encontrada.')).toBeInTheDocument()
  })

  it('sem contas cadastradas, mostra estado vazio em vez do formulário', () => {
    renderModal({ accounts: [] })

    expect(
      screen.getByText(/precisa de uma conta bancária antes de cadastrar um cartão/i),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Conta vinculada')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adicionar' })).not.toBeInTheDocument()

    // Só resta o botão de fechar — clicá-lo não deve chamar a action, já
    // que não há nada válido para submeter.
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(addCreditCard).not.toHaveBeenCalled()
  })
})
