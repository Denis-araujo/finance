import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/transactions', () => ({
  createTransaction: vi.fn(),
  recategorize: vi.fn(),
}))
vi.mock('@/lib/db/categories', () => ({
  createCategory: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createTransaction, recategorize } from '@/lib/db/transactions'
import { createCategory } from '@/lib/db/categories'
import { auth } from '@/lib/auth'
import { criarTransacao, recategorizarTransacao, criarCategoria } from './actions'

const dadosValidos = {
  descricao: 'Supermercado',
  valor: '150,00',
  data: '2026-07-25',
  tipo: 'DESPESA' as const,
  categoryId: 'cat-1',
  accountId: 'acc-1',
  creditCardId: null,
  moeda: 'BRL' as const,
}

describe('criarTransacao', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const resultado = await criarTransacao(dadosValidos)
    expect(resultado).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(createTransaction).not.toHaveBeenCalled()
  })

  it('recusa descrição vazia', async () => {
    const resultado = await criarTransacao({ ...dadosValidos, descricao: '  ' })
    expect(resultado.ok).toBe(false)
  })

  it('recusa quando não há conta nem cartão', async () => {
    const resultado = await criarTransacao({
      ...dadosValidos,
      accountId: null,
      creditCardId: null,
    })
    expect(resultado).toEqual({ ok: false, error: 'Escolha uma conta ou um cartão.' })
  })

  it('recusa quando conta e cartão são informados juntos', async () => {
    const resultado = await criarTransacao({
      ...dadosValidos,
      accountId: 'acc-1',
      creditCardId: 'card-1',
    })
    expect(resultado).toEqual({
      ok: false,
      error: 'Escolha só uma conta ou um cartão, não os dois.',
    })
  })

  it('converte o valor pra centavos', async () => {
    await criarTransacao(dadosValidos)

    const args = vi.mocked(createTransaction).mock.calls[0][0]
    expect(args.valor).toBe(15000)
  })

  it('repassa a categoria de receita sem zerar (receita também é categorizável)', async () => {
    await criarTransacao({ ...dadosValidos, tipo: 'RECEITA', categoryId: 'cat-receita' })

    const args = vi.mocked(createTransaction).mock.calls[0][0]
    expect(args.tipo).toBe('RECEITA')
    expect(args.categoryId).toBe('cat-receita')
  })

  it('grava userId da sessão, não um valor arbitrário', async () => {
    await criarTransacao(dadosValidos)

    const args = vi.mocked(createTransaction).mock.calls[0][0]
    expect(args.userId).toBe('u1')
  })

  it('repassa o erro quando createTransaction rejeita categoria/conta/cartão que não pertencem ao usuário', async () => {
    vi.mocked(createTransaction).mockRejectedValue(new Error('Categoria não encontrada.'))

    const resultado = await criarTransacao(dadosValidos)
    expect(resultado).toEqual({ ok: false, error: 'Categoria não encontrada.' })
  })
})

describe('recategorizarTransacao', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const resultado = await recategorizarTransacao('tx-1', 'cat-1')
    expect(resultado).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(recategorize).not.toHaveBeenCalled()
  })

  it('retorna erro quando a transação não é encontrada ou a categoria não pertence ao usuário', async () => {
    vi.mocked(recategorize).mockResolvedValue(false)

    const resultado = await recategorizarTransacao('tx-inexistente', 'cat-1')
    expect(resultado).toEqual({ ok: false, error: 'Não foi possível recategorizar.' })
  })

  it('recategoriza com sucesso', async () => {
    vi.mocked(recategorize).mockResolvedValue(true)

    const resultado = await recategorizarTransacao('tx-1', 'cat-1')
    expect(resultado).toEqual({ ok: true })
    expect(recategorize).toHaveBeenCalledWith('tx-1', 'u1', 'cat-1')
  })
})

describe('criarCategoria', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const resultado = await criarCategoria({ nome: 'Pets', cor: 'oklch(58% 0.16 25)' })
    expect(resultado).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(createCategory).not.toHaveBeenCalled()
  })

  it('recusa nome vazio', async () => {
    const resultado = await criarCategoria({ nome: '   ', cor: 'oklch(58% 0.16 25)' })
    expect(resultado.ok).toBe(false)
    expect(createCategory).not.toHaveBeenCalled()
  })

  it('cria a categoria com tipo DESPESA e ícone padrão, gravando o userId da sessão', async () => {
    const resultado = await criarCategoria({ nome: '  Pets  ', cor: 'oklch(58% 0.16 25)' })

    expect(resultado).toEqual({ ok: true })
    expect(createCategory).toHaveBeenCalledWith({
      userId: 'u1',
      nome: 'Pets',
      cor: 'oklch(58% 0.16 25)',
      tipo: 'DESPESA',
      icone: '🏷️',
    })
  })
})
