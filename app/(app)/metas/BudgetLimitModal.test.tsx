import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { Category } from '@/lib/db/categories'

vi.mock('./actions', () => ({ saveBudgetLimit: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { saveBudgetLimit } from './actions'
import { BudgetLimitModal } from './BudgetLimitModal'

function category(id: string, nome: string): Category {
  return {
    id,
    userId: 'user-1',
    nome,
    icone: '🍽️',
    cor: 'oklch(58% 0.16 25)',
    tipo: 'DESPESA',
    parentId: null,
  }
}

const CATEGORIES = [category('cat-1', 'Alimentação'), category('cat-2', 'Transporte')]

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(saveBudgetLimit).mockResolvedValue({ ok: true })
})

describe('BudgetLimitModal', () => {
  it('não renderiza nada quando fechado', () => {
    render(
      <BudgetLimitModal
        open={false}
        onClose={() => {}}
        categories={CATEGORIES}
        initialCategoryId={null}
        currency="BRL"
      />,
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('salva o limite e fecha', async () => {
    const onClose = vi.fn()
    render(
      <BudgetLimitModal
        open
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId={null}
        currency="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '800,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())

    expect(saveBudgetLimit).toHaveBeenCalledWith({
      categoryId: 'cat-1',
      amount: '800,00',
      currency: 'BRL',
    })
  })

  it('mostra o erro do servidor e não fecha', async () => {
    vi.mocked(saveBudgetLimit).mockResolvedValue({ ok: false, error: 'Informe um valor válido.' })
    const onClose = vi.fn()
    render(
      <BudgetLimitModal
        open
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId={null}
        currency="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Informe um valor válido.')
    expect(onClose).not.toHaveBeenCalled()
  })

  // Repro 1 do achado #1: "+ Definir limite" duas vezes seguidas — a `key`
  // em MetasView.tsx é 'nova' nas duas aberturas, então a instância não
  // remonta. Sem reset(), o valor digitado na primeira tentativa vazaria
  // para a segunda e um clique em Salvar gravaria um limite não pretendido.
  it('limpa os campos ao cancelar e reabrir com a mesma key (nova)', () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <BudgetLimitModal
        open
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId={null}
        currency="BRL"
      />,
    )

    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'cat-2' } })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '500,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    rerender(
      <BudgetLimitModal
        open={false}
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId={null}
        currency="BRL"
      />,
    )
    rerender(
      <BudgetLimitModal
        open
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId={null}
        currency="BRL"
      />,
    )

    expect(screen.getByPlaceholderText('0,00')).toHaveValue('')
    expect(screen.getByLabelText('Categoria')).toHaveValue('cat-1')
  })

  // Repro 2 do achado #1: "Editar" na mesma categoria duas vezes — a `key`
  // também repete (mesmo categoryId), preservando a instância. Um erro
  // anterior não pode sobreviver à reabertura.
  it('limpa valor e erro ao cancelar e reabrir para editar a mesma categoria', async () => {
    vi.mocked(saveBudgetLimit).mockResolvedValue({ ok: false, error: 'Informe um valor válido.' })
    const onClose = vi.fn()
    const { rerender } = render(
      <BudgetLimitModal
        open
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId="cat-2"
        currency="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe um valor válido.')

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    rerender(
      <BudgetLimitModal
        open={false}
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId="cat-2"
        currency="BRL"
      />,
    )
    rerender(
      <BudgetLimitModal
        open
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId="cat-2"
        currency="BRL"
      />,
    )

    expect(screen.getByPlaceholderText('0,00')).toHaveValue('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('limpa os campos após salvar com sucesso', async () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <BudgetLimitModal
        open
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId={null}
        currency="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '800,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())

    rerender(
      <BudgetLimitModal
        open={false}
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId={null}
        currency="BRL"
      />,
    )
    rerender(
      <BudgetLimitModal
        open
        onClose={onClose}
        categories={CATEGORIES}
        initialCategoryId={null}
        currency="BRL"
      />,
    )

    expect(screen.getByPlaceholderText('0,00')).toHaveValue('')
  })
})
