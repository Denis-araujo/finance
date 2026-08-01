import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('./actions', () => ({ addGoal: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { addGoal } from './actions'
import { NewGoalModal } from './NewGoalModal'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(addGoal).mockResolvedValue({ ok: true })
})

describe('NewGoalModal', () => {
  it('não renderiza nada quando fechado', () => {
    render(<NewGoalModal open={false} onClose={() => {}} currency="BRL" />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('cria a meta e fecha', async () => {
    const onClose = vi.fn()
    render(<NewGoalModal open onClose={onClose} currency="BRL" />)

    fireEvent.change(screen.getByPlaceholderText('Ex: Reserva de emergência'), { target: { value: 'Viagem' } })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '12000,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar meta' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())

    expect(addGoal).toHaveBeenCalledWith({
      name: 'Viagem',
      targetAmount: '12000,00',
      deadline: '',
      currency: 'BRL',
    })
  })

  it('mostra o erro do servidor e não fecha', async () => {
    vi.mocked(addGoal).mockResolvedValue({ ok: false, error: 'Informe um valor maior que zero.' })
    const onClose = vi.fn()
    render(<NewGoalModal open onClose={onClose} currency="BRL" />)

    fireEvent.change(screen.getByPlaceholderText('Ex: Reserva de emergência'), { target: { value: 'Viagem' } })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '10,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar meta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Informe um valor maior que zero.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('valida nome vazio antes de chamar o servidor', async () => {
    render(<NewGoalModal open onClose={() => {}} currency="BRL" />)

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '100,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar meta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Informe um nome para a meta.')
    expect(addGoal).not.toHaveBeenCalled()
  })

  it('limpa os campos ao cancelar e reabrir', () => {
    const onClose = vi.fn()
    const { rerender } = render(<NewGoalModal open onClose={onClose} currency="BRL" />)

    fireEvent.change(screen.getByPlaceholderText('Ex: Reserva de emergência'), { target: { value: 'Viagem' } })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '12000,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    rerender(<NewGoalModal open={false} onClose={onClose} currency="BRL" />)
    rerender(<NewGoalModal open onClose={onClose} currency="BRL" />)

    expect(screen.getByPlaceholderText('Ex: Reserva de emergência')).toHaveValue('')
    expect(screen.getByPlaceholderText('0,00')).toHaveValue('')
  })

  it('limpa os campos após criar a meta com sucesso', async () => {
    const onClose = vi.fn()
    const { rerender } = render(<NewGoalModal open onClose={onClose} currency="BRL" />)

    fireEvent.change(screen.getByPlaceholderText('Ex: Reserva de emergência'), { target: { value: 'Viagem' } })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '12000,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar meta' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())

    rerender(<NewGoalModal open={false} onClose={onClose} currency="BRL" />)
    rerender(<NewGoalModal open onClose={onClose} currency="BRL" />)

    expect(screen.getByPlaceholderText('Ex: Reserva de emergência')).toHaveValue('')
    expect(screen.getByPlaceholderText('0,00')).toHaveValue('')
  })
})
