import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { Category } from '@prisma/client'
import type { ImportComLinhas } from '@/lib/db/imports'
import { RevisaoImportacao } from './RevisaoImportacao'
import { recategorizarLinha, excluirLinha, confirmarImportacao } from './actions'

vi.mock('./actions', () => ({
  recategorizarLinha: vi.fn().mockResolvedValue({ ok: true }),
  excluirLinha: vi.fn().mockResolvedValue({ ok: true }),
  confirmarImportacao: vi.fn().mockResolvedValue({ ok: true }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

function categoria(overrides: Partial<Category> = {}): Category {
  return {
    id: 'cat-1',
    userId: 'u1',
    nome: 'Alimentação',
    icone: '🍽️',
    cor: 'oklch(58% 0.16 25)',
    tipo: 'DESPESA',
    parentId: null,
    ...overrides,
  }
}

type Linha = ImportComLinhas['transactions'][number]

function linha(overrides: Partial<Linha> = {}): Linha {
  const cat = overrides.category === undefined ? categoria() : overrides.category
  return {
    id: 'tx-1',
    userId: 'u1',
    data: new Date('2026-07-20'),
    valor: 3450,
    descricao: 'Supermercado',
    tipo: 'DESPESA',
    status: 'PENDENTE_REVISAO',
    origem: 'IMPORTADA',
    accountId: 'acc-1',
    creditCardId: null,
    categoryId: cat?.id ?? null,
    installmentId: null,
    importId: 'imp-1',
    transferId: null,
    criadoEm: new Date('2026-07-20'),
    ...overrides,
    category: cat,
  } as Linha
}

function importacao(overrides: Partial<ImportComLinhas> = {}): ImportComLinhas {
  return {
    id: 'imp-1',
    userId: 'u1',
    nomeArquivo: 'extrato.csv',
    formato: 'csv',
    status: 'AGUARDANDO_REVISAO',
    totalLinhas: 1,
    totalImportadas: 1,
    totalRevisao: 0,
    erro: null,
    criadoEm: new Date('2026-07-20'),
    transactions: [linha()],
    ...overrides,
  } as ImportComLinhas
}

describe('RevisaoImportacao', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lista as linhas pendentes', () => {
    render(
      <RevisaoImportacao importacao={importacao()} categorias={[categoria()]} moedaBase="BRL" />,
    )
    expect(screen.getByText('Supermercado')).toBeInTheDocument()
  })

  it('marca linha sem categoria como pendente', () => {
    render(
      <RevisaoImportacao
        importacao={importacao({ transactions: [linha({ category: null, categoryId: null })] })}
        categorias={[categoria()]}
        moedaBase="BRL"
      />,
    )
    expect(screen.getByText('Sem categoria')).toBeInTheDocument()
  })

  it('permite recategorizar uma linha', () => {
    const transporte = categoria({ id: 'cat-transporte', nome: 'Transporte' })
    render(
      <RevisaoImportacao
        importacao={importacao()}
        categorias={[categoria(), transporte]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Editar categoria de Supermercado' }))
    fireEvent.click(screen.getByRole('button', { name: 'Categorizar Supermercado como Transporte' }))

    expect(recategorizarLinha).toHaveBeenCalledWith('tx-1', 'cat-transporte')
  })

  it('oferece só categorias compatíveis com o tipo da linha', () => {
    const transporte = categoria({ id: 'cat-transporte', nome: 'Transporte', tipo: 'DESPESA' })
    const salario = categoria({ id: 'cat-salario', nome: 'Salário', tipo: 'RECEITA' })
    render(
      <RevisaoImportacao
        importacao={importacao({ transactions: [linha({ tipo: 'DESPESA' })] })}
        categorias={[categoria(), transporte, salario]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Editar categoria de Supermercado' }))

    expect(
      screen.getByRole('button', { name: 'Categorizar Supermercado como Transporte' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Categorizar Supermercado como Salário' }),
    ).not.toBeInTheDocument()
  })

  it('permite excluir uma linha', () => {
    render(
      <RevisaoImportacao importacao={importacao()} categorias={[categoria()]} moedaBase="BRL" />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Excluir Supermercado' }))

    expect(excluirLinha).toHaveBeenCalledWith('tx-1')
  })

  it('confirma a importação inteira', () => {
    render(
      <RevisaoImportacao importacao={importacao()} categorias={[categoria()]} moedaBase="BRL" />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar importação' }))

    expect(confirmarImportacao).toHaveBeenCalledWith('imp-1')
  })

  it('não oferece confirmação quando a importação já foi concluída', () => {
    render(
      <RevisaoImportacao
        importacao={importacao({ status: 'CONCLUIDA' })}
        categorias={[categoria()]}
        moedaBase="BRL"
      />,
    )

    expect(screen.queryByRole('button', { name: 'Confirmar importação' })).not.toBeInTheDocument()
    expect(screen.getByText('Importação concluída.')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Editar categoria de/ }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Excluir/ })).not.toBeInTheDocument()
  })

  it('mostra estado vazio quando todas as linhas foram excluídas', () => {
    render(
      <RevisaoImportacao
        importacao={importacao({ transactions: [] })}
        categorias={[categoria()]}
        moedaBase="BRL"
      />,
    )

    expect(screen.getByText('Nenhuma linha para revisar.')).toBeInTheDocument()
  })

  it('ainda oferece confirmar importação quando todas as linhas foram excluídas', () => {
    // Regressão: o import fica AGUARDANDO_REVISAO com 0 linhas quando o
    // usuário exclui todas durante a revisão. Sem o botão, não haveria
    // como sair desse estado (ver `createImportComLinhas`, que evita o
    // mesmo problema para importações que já nascem vazias).
    render(
      <RevisaoImportacao
        importacao={importacao({ status: 'AGUARDANDO_REVISAO', transactions: [] })}
        categorias={[categoria()]}
        moedaBase="BRL"
      />,
    )

    expect(screen.getByRole('button', { name: 'Confirmar importação' })).toBeInTheDocument()
  })

  it('mostra o aviso de duplicadas e malformadas quando informados', () => {
    render(
      <RevisaoImportacao
        importacao={importacao()}
        categorias={[categoria()]}
        moedaBase="BRL"
        duplicadas={3}
        malformadas={1}
      />,
    )

    expect(
      screen.getByText('3 linhas duplicadas foram ignoradas. 1 linha não pôde ser lida.'),
    ).toBeInTheDocument()
  })

  it('não mostra aviso quando duplicadas e malformadas são zero ou ausentes', () => {
    render(
      <RevisaoImportacao importacao={importacao()} categorias={[categoria()]} moedaBase="BRL" />,
    )

    expect(screen.queryByText(/foram ignoradas/)).not.toBeInTheDocument()
    expect(screen.queryByText(/não pôde ser lida/)).not.toBeInTheDocument()
  })
})
