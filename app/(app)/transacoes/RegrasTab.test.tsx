import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { Category } from '@prisma/client'
import type { RegraComCategoria } from '@/lib/db/categoryRules'
import { RegrasTab } from './RegrasTab'
import { criarRegra, alternarRegraAtiva, excluirRegra } from './regrasActions'

vi.mock('./regrasActions', () => ({
  criarRegra: vi.fn().mockResolvedValue({ ok: true }),
  alternarRegraAtiva: vi.fn().mockResolvedValue({ ok: true }),
  excluirRegra: vi.fn().mockResolvedValue({ ok: true }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

function categoria(overrides: Partial<Category> = {}): Category {
  return {
    id: 'cat-1',
    userId: 'u1',
    nome: 'Transporte',
    icone: '🚗',
    cor: 'oklch(50% 0.13 70)',
    tipo: 'DESPESA',
    parentId: null,
    ...overrides,
  }
}

function regra(overrides: Partial<RegraComCategoria> = {}): RegraComCategoria {
  const cat = overrides.category ?? categoria()
  return {
    id: 'regra-1',
    userId: 'u1',
    padraoDescricao: 'uber',
    categoryId: cat.id,
    ativa: true,
    criadoEm: new Date('2026-07-20'),
    ...overrides,
    category: cat,
  }
}

describe('RegrasTab', () => {
  beforeEach(() => vi.clearAllMocks())

  it('mostra estado vazio quando não há regras', () => {
    render(<RegrasTab regras={[]} categorias={[categoria()]} />)
    expect(screen.getByText('Nenhuma regra ainda.')).toBeInTheDocument()
  })

  it('lista as regras existentes com a categoria', () => {
    render(<RegrasTab regras={[regra()]} categorias={[categoria()]} />)

    expect(screen.getByText('uber')).toBeInTheDocument()
    expect(screen.getByText('Transporte')).toBeInTheDocument()
  })

  it('cria uma regra nova', () => {
    render(<RegrasTab regras={[]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: '+ Nova regra' }))
    fireEvent.change(screen.getByPlaceholderText('Texto na descrição (ex: uber)'), {
      target: { value: 'ifood' },
    })
    fireEvent.change(screen.getByLabelText('Categoria da regra'), { target: { value: 'cat-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(criarRegra).toHaveBeenCalledWith('ifood', 'cat-1')
  })

  it('mantém o salvar desabilitado enquanto o padrão está vazio', () => {
    render(<RegrasTab regras={[]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: '+ Nova regra' }))

    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled()
  })

  it('desativa uma regra ativa', () => {
    render(<RegrasTab regras={[regra({ ativa: true })]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Desativar regra uber' }))

    expect(alternarRegraAtiva).toHaveBeenCalledWith('regra-1', false)
  })

  it('reativa uma regra inativa', () => {
    render(<RegrasTab regras={[regra({ ativa: false })]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Ativar regra uber' }))

    expect(alternarRegraAtiva).toHaveBeenCalledWith('regra-1', true)
  })

  it('exclui uma regra', () => {
    render(<RegrasTab regras={[regra()]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Excluir regra uber' }))

    expect(excluirRegra).toHaveBeenCalledWith('regra-1')
  })
})
