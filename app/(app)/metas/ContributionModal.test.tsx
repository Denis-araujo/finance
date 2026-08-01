import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { GoalRow } from '@/lib/db/goals'

vi.mock('./actions', () => ({ addGoalContribution: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { addGoalContribution } from './actions'
import { ContributionModal } from './ContributionModal'

const GOAL: GoalRow = {
  id: 'goal-1',
  name: 'Reserva de emergência',
  icon: null,
  targetAmount: 600_000,
  currentAmount: 100_000,
  deadline: null,
  completed: false,
  createdAt: new Date('2026-01-01T00:00:00Z'),
}

const GOAL_B: GoalRow = {
  id: 'goal-2',
  name: 'Viagem',
  icon: null,
  targetAmount: 300_000,
  currentAmount: 50_000,
  deadline: null,
  completed: false,
  createdAt: new Date('2026-01-01T00:00:00Z'),
}

const TODAY = new Date('2026-07-15T00:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(addGoalContribution).mockResolvedValue({ ok: true })
})

describe('ContributionModal', () => {
  it('não renderiza sem meta selecionada', () => {
    render(
      <ContributionModal open onClose={() => {}} goal={null} currency="BRL" today={TODAY} />,
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('mostra o nome da meta e usa hoje como data padrão', async () => {
    render(
      <ContributionModal open onClose={() => {}} goal={GOAL} currency="BRL" today={TODAY} />,
    )

    expect(screen.getByText(/Reserva de emergência/)).toBeInTheDocument()
    expect(screen.getByLabelText('Data')).toHaveValue('2026-07-15')
  })

  it('registra o aporte', async () => {
    const onClose = vi.fn()
    render(<ContributionModal open onClose={onClose} goal={GOAL} currency="BRL" today={TODAY} />)

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '500,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())

    expect(addGoalContribution).toHaveBeenCalledWith({
      goalId: 'goal-1',
      amount: '500,00',
      date: '2026-07-15',
      currency: 'BRL',
    })
  })

  it('mostra o erro do servidor e não fecha', async () => {
    vi.mocked(addGoalContribution).mockResolvedValue({
      ok: false,
      error: 'A data do aporte não pode ser futura.',
    })
    const onClose = vi.fn()
    render(<ContributionModal open onClose={onClose} goal={GOAL} currency="BRL" today={TODAY} />)

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '500,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A data do aporte não pode ser futura.',
    )
    expect(onClose).not.toHaveBeenCalled()
  })

  it('limpa os campos ao fechar e reabrir com outra meta', () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <ContributionModal open onClose={onClose} goal={GOAL} currency="BRL" today={TODAY} />,
    )

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '500,00' } })
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-07-10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    rerender(
      <ContributionModal open={false} onClose={onClose} goal={null} currency="BRL" today={TODAY} />,
    )
    rerender(
      <ContributionModal open onClose={onClose} goal={GOAL_B} currency="BRL" today={TODAY} />,
    )

    expect(screen.getByText(/Viagem/)).toBeInTheDocument()
    expect(screen.getByPlaceholderText('0,00')).toHaveValue('')
    expect(screen.getByLabelText('Data')).toHaveValue('2026-07-15')
  })

  it('limpa os campos após registrar o aporte com sucesso', async () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <ContributionModal open onClose={onClose} goal={GOAL} currency="BRL" today={TODAY} />,
    )

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '500,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())

    rerender(
      <ContributionModal open={false} onClose={onClose} goal={null} currency="BRL" today={TODAY} />,
    )
    rerender(
      <ContributionModal open onClose={onClose} goal={GOAL} currency="BRL" today={TODAY} />,
    )

    expect(screen.getByPlaceholderText('0,00')).toHaveValue('')
    expect(screen.getByLabelText('Data')).toHaveValue('2026-07-15')
  })
})
