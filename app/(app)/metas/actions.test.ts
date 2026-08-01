import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mesma forma de mock de app/(app)/transacoes/actions.test.ts: vi.mock é
// içado para o topo, então os imports abaixo já chegam mockados.
vi.mock('@/lib/db/goals', () => ({
  createGoal: vi.fn(),
  addContribution: vi.fn(),
  completeGoal: vi.fn(),
}))
vi.mock('@/lib/db/budgets', () => ({ setBudgetLimit: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createGoal, addContribution, completeGoal } from '@/lib/db/goals'
import { setBudgetLimit } from '@/lib/db/budgets'
import { auth } from '@/lib/auth'
import { addGoal, addGoalContribution, finishGoal, saveBudgetLimit } from './actions'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(createGoal).mockResolvedValue(undefined)
  vi.mocked(addContribution).mockResolvedValue(true)
  vi.mocked(completeGoal).mockResolvedValue(true)
  vi.mocked(setBudgetLimit).mockResolvedValue(true)
})

describe('addGoal', () => {
  it('cria a meta convertendo valor e prazo', async () => {
    const result = await addGoal({
      name: 'Reserva',
      targetAmount: '6.000,00',
      deadline: '2026-12',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: true })
    expect(createGoal).toHaveBeenCalledWith({
      userId: 'user-1',
      name: 'Reserva',
      targetAmount: 600_000,
      deadline: new Date('2026-12-01T00:00:00Z'),
    })
  })

  it('aceita meta sem prazo', async () => {
    await addGoal({ name: 'Reserva', targetAmount: '100,00', deadline: '', currency: 'BRL' })

    expect(createGoal).toHaveBeenCalledWith(expect.objectContaining({ deadline: null }))
  })

  it('recusa nome vazio', async () => {
    const result = await addGoal({
      name: '   ',
      targetAmount: '100,00',
      deadline: '',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Informe um nome para a meta.' })
    expect(createGoal).not.toHaveBeenCalled()
  })

  it('recusa valor-alvo zero', async () => {
    const result = await addGoal({
      name: 'Reserva',
      targetAmount: '0,00',
      deadline: '',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Informe um valor maior que zero.' })
    expect(createGoal).not.toHaveBeenCalled()
  })

  it('recusa sem sessão', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const result = await addGoal({
      name: 'Reserva',
      targetAmount: '100,00',
      deadline: '',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
  })
})

describe('addGoalContribution', () => {
  it('registra o aporte', async () => {
    const result = await addGoalContribution({
      goalId: 'goal-1',
      amount: '500,00',
      date: '2026-07-05',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: true })
    expect(addContribution).toHaveBeenCalledWith({
      userId: 'user-1',
      goalId: 'goal-1',
      amount: 50_000,
      date: new Date('2026-07-05T00:00:00Z'),
    })
  })

  it('recusa valor zero', async () => {
    const result = await addGoalContribution({
      goalId: 'goal-1',
      amount: '0',
      date: '2026-07-05',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Informe um valor maior que zero.' })
    expect(addContribution).not.toHaveBeenCalled()
  })

  it('recusa data futura', async () => {
    const amanha = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 10)

    const result = await addGoalContribution({
      goalId: 'goal-1',
      amount: '100,00',
      date: amanha,
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'A data do aporte não pode ser futura.' })
    expect(addContribution).not.toHaveBeenCalled()
  })

  it('devolve erro genérico quando a meta não é do usuário', async () => {
    vi.mocked(addContribution).mockResolvedValue(false)

    const result = await addGoalContribution({
      goalId: 'goal-alheia',
      amount: '100,00',
      date: '2026-07-05',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Meta não encontrada.' })
  })
})

describe('finishGoal', () => {
  it('conclui a meta', async () => {
    expect(await finishGoal('goal-1')).toEqual({ ok: true })
    expect(completeGoal).toHaveBeenCalledWith('user-1', 'goal-1')
  })

  it('devolve erro genérico quando a meta não é do usuário', async () => {
    vi.mocked(completeGoal).mockResolvedValue(false)

    expect(await finishGoal('goal-alheia')).toEqual({ ok: false, error: 'Meta não encontrada.' })
  })
})

describe('saveBudgetLimit', () => {
  it('grava o limite no mês corrente', async () => {
    const result = await saveBudgetLimit({
      categoryId: 'cat-1',
      amount: '800,00',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: true })
    expect(setBudgetLimit).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', categoryId: 'cat-1', monthlyAmount: 80_000 }),
    )
  })

  it('aceita zero, que equivale a remover o limite', async () => {
    const result = await saveBudgetLimit({ categoryId: 'cat-1', amount: '0', currency: 'BRL' })

    expect(result).toEqual({ ok: true })
    expect(setBudgetLimit).toHaveBeenCalledWith(
      expect.objectContaining({ monthlyAmount: 0 }),
    )
  })

  it('recusa valor ilegível', async () => {
    const result = await saveBudgetLimit({ categoryId: 'cat-1', amount: 'abc', currency: 'BRL' })

    expect(result).toEqual({ ok: false, error: 'Informe um valor válido.' })
    expect(setBudgetLimit).not.toHaveBeenCalled()
  })

  it('devolve erro genérico quando a categoria não é do usuário', async () => {
    vi.mocked(setBudgetLimit).mockResolvedValue(false)

    const result = await saveBudgetLimit({
      categoryId: 'cat-alheia',
      amount: '100,00',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Categoria não encontrada.' })
  })
})
