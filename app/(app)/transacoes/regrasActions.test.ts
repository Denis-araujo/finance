import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/categoryRules', () => ({
  createCategoryRule: vi.fn(),
  toggleCategoryRule: vi.fn(),
  deleteCategoryRule: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createCategoryRule, toggleCategoryRule, deleteCategoryRule } from '@/lib/db/categoryRules'
import { auth } from '@/lib/auth'
import { criarRegra, alternarRegraAtiva, excluirRegra } from './regrasActions'

describe('regrasActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('criarRegra recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    expect(await criarRegra('uber', 'cat-1')).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(createCategoryRule).not.toHaveBeenCalled()
  })

  it('criarRegra recusa padrão vazio', async () => {
    expect(await criarRegra('   ', 'cat-1')).toEqual({
      ok: false,
      error: 'Informe um texto para a regra.',
    })
    expect(createCategoryRule).not.toHaveBeenCalled()
  })

  it('criarRegra grava o padrão sem espaço em volta', async () => {
    vi.mocked(createCategoryRule).mockResolvedValue(true)

    expect(await criarRegra('  uber  ', 'cat-1')).toEqual({ ok: true })
    expect(createCategoryRule).toHaveBeenCalledWith('u1', 'uber', 'cat-1')
  })

  it('criarRegra devolve erro quando a categoria não é do usuário', async () => {
    vi.mocked(createCategoryRule).mockResolvedValue(false)

    expect(await criarRegra('uber', 'cat-de-outro')).toEqual({
      ok: false,
      error: 'Categoria não encontrada.',
    })
  })

  it('alternarRegraAtiva usa o userId da sessão', async () => {
    vi.mocked(toggleCategoryRule).mockResolvedValue(true)

    expect(await alternarRegraAtiva('regra-1', false)).toEqual({ ok: true })
    expect(toggleCategoryRule).toHaveBeenCalledWith('regra-1', 'u1', false)
  })

  it('alternarRegraAtiva devolve erro quando a regra não é do usuário', async () => {
    vi.mocked(toggleCategoryRule).mockResolvedValue(false)

    expect(await alternarRegraAtiva('regra-1', false)).toEqual({
      ok: false,
      error: 'Não foi possível atualizar a regra.',
    })
  })

  it('excluirRegra usa o userId da sessão', async () => {
    vi.mocked(deleteCategoryRule).mockResolvedValue(true)

    expect(await excluirRegra('regra-1')).toEqual({ ok: true })
    expect(deleteCategoryRule).toHaveBeenCalledWith('regra-1', 'u1')
  })

  it('excluirRegra devolve erro quando a regra não é do usuário', async () => {
    vi.mocked(deleteCategoryRule).mockResolvedValue(false)

    expect(await excluirRegra('regra-1')).toEqual({
      ok: false,
      error: 'Não foi possível excluir a regra.',
    })
  })
})
