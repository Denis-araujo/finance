import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import type { Category } from '@prisma/client'
import type { TransacaoComRelacoes } from '@/lib/db/transactions'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { ThemeProvider } from '@/components/ui/ThemeProvider'
import { TransacoesView } from './TransacoesView'
import { recategorizarTransacao } from './actions'

vi.mock('./actions', () => ({
  recategorizarTransacao: vi.fn().mockResolvedValue({ ok: true }),
  criarTransacao: vi.fn().mockResolvedValue({ ok: true }),
}))
vi.mock('@/app/(app)/actions', () => ({ sair: vi.fn() }))

/** CabecalhoPagina precisa do ThemeProvider (useTheme) e das props de usuário. */
function renderView(props: Partial<ComponentProps<typeof TransacoesView>> = {}) {
  return render(
    <ThemeProvider>
      <TransacoesView
        transacoesIniciais={[]}
        categorias={[]}
        contas={[]}
        moedaBase="BRL"
        nomeUsuario="Rafael"
        email="rafael@exemplo.com"
        {...props}
      />
    </ThemeProvider>,
  )
}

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

function conta(overrides: Partial<ContaComCartoes> = {}): ContaComCartoes {
  return {
    id: 'acc-1',
    userId: 'u1',
    nome: 'Conta corrente',
    instituicao: 'Nubank',
    tipo: 'CORRENTE',
    moeda: 'BRL',
    saldoAtual: 100_000,
    arquivada: false,
    criadoEm: new Date('2026-01-01'),
    creditCards: [],
    ...overrides,
  }
}

function transacao(overrides: Partial<TransacaoComRelacoes> = {}): TransacaoComRelacoes {
  const cat = overrides.category ?? categoria()
  return {
    id: overrides.id ?? 'tx-1',
    userId: 'u1',
    data: new Date('2026-07-25'),
    valor: 1000,
    descricao: 'Mercado',
    tipo: 'DESPESA',
    status: 'CONFIRMADA',
    origem: 'MANUAL',
    accountId: 'acc-1',
    creditCardId: null,
    categoryId: cat.id,
    installmentId: null,
    importId: null,
    transferId: null,
    criadoEm: new Date('2026-07-25'),
    category: cat,
    account: conta(),
    creditCard: null,
    ...overrides,
  }
}

describe('TransacoesView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // clearAllMocks zera as chamadas, não a implementação — reafirmar o
    // sucesso aqui evita que o teste de erro vaze para os seguintes.
    vi.mocked(recategorizarTransacao).mockResolvedValue({ ok: true })
  })

  it('lista as transações', () => {
    renderView({
      transacoesIniciais: [transacao()],
      categorias: [categoria()],
      contas: [conta()],
    })
    expect(screen.getByText('Mercado')).toBeInTheDocument()
  })

  it('filtra pela busca em tempo real', () => {
    renderView({
      transacoesIniciais: [
        transacao({ id: 'a', descricao: 'Mercado Extra' }),
        transacao({ id: 'b', descricao: 'Uber' }),
      ],
      categorias: [categoria()],
      contas: [conta()],
    })

    fireEvent.change(screen.getByPlaceholderText('Buscar por descrição...'), {
      target: { value: 'uber' },
    })

    expect(screen.queryByText('Mercado Extra')).not.toBeInTheDocument()
    expect(screen.getByText('Uber')).toBeInTheDocument()
  })

  it('filtra por chip de categoria', () => {
    const alimentacao = categoria({ id: 'cat-alimentacao', nome: 'Alimentação' })
    const transporte = categoria({ id: 'cat-transporte', nome: 'Transporte' })
    renderView({
      transacoesIniciais: [
        transacao({
          id: 'a',
          descricao: 'Mercado',
          category: alimentacao,
          categoryId: alimentacao.id,
        }),
        transacao({
          id: 'b',
          descricao: 'Uber',
          category: transporte,
          categoryId: transporte.id,
        }),
      ],
      categorias: [alimentacao, transporte],
      contas: [conta()],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Transporte' }))

    expect(screen.queryByText('Mercado')).not.toBeInTheDocument()
    expect(screen.getByText('Uber')).toBeInTheDocument()
  })

  it('mostra estado vazio e permite limpar filtros', () => {
    renderView({
      transacoesIniciais: [transacao({ descricao: 'Mercado' })],
      categorias: [categoria()],
      contas: [conta()],
    })

    fireEvent.change(screen.getByPlaceholderText('Buscar por descrição...'), {
      target: { value: 'nada-corresponde' },
    })
    expect(
      screen.getByText('Nenhuma transação encontrada com esses filtros.'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(screen.getByText('Mercado')).toBeInTheDocument()
  })

  it('permite recategorizar uma transação pelo dropdown da linha', () => {
    const alimentacao = categoria({ id: 'cat-alimentacao', nome: 'Alimentação' })
    const transporte = categoria({ id: 'cat-transporte', nome: 'Transporte' })
    renderView({
      transacoesIniciais: [
        transacao({ descricao: 'Uber', category: transporte, categoryId: transporte.id }),
      ],
      categorias: [alimentacao, transporte],
      contas: [conta()],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Editar categoria de Uber' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Categorizar Uber como Alimentação' }),
    )

    expect(recategorizarTransacao).toHaveBeenCalledWith('tx-1', 'cat-alimentacao')
  })

  it('mostra o erro quando a recategorização falha', async () => {
    vi.mocked(recategorizarTransacao).mockResolvedValue({
      ok: false,
      error: 'Não foi possível recategorizar.',
    })
    const alimentacao = categoria({ id: 'cat-alimentacao', nome: 'Alimentação' })
    const transporte = categoria({ id: 'cat-transporte', nome: 'Transporte' })
    renderView({
      transacoesIniciais: [
        transacao({ descricao: 'Uber', category: transporte, categoryId: transporte.id }),
      ],
      categorias: [alimentacao, transporte],
      contas: [conta()],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Editar categoria de Uber' }))
    fireEvent.click(screen.getByRole('button', { name: 'Categorizar Uber como Alimentação' }))

    await waitFor(() =>
      expect(screen.getByText('Não foi possível recategorizar.')).toBeInTheDocument(),
    )
  })

  it('mantém o filtro de cartão visível e a conta destacada ao selecionar um cartão', () => {
    const contaComCartao = conta({
      creditCards: [
        {
          id: 'card-1',
          userId: 'u1',
          accountId: 'acc-1',
          nome: 'Cartão Nubank',
          bandeira: null,
          limite: 500_000,
          diaFechamento: 20,
          diaVencimento: 27,
          arquivado: false,
          criadoEm: new Date('2026-01-01'),
        },
      ],
    })
    renderView({
      transacoesIniciais: [transacao()],
      categorias: [categoria()],
      contas: [contaComCartao],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cartão Nubank' }))

    // Antes do fix, escolher o cartão trocava filtros.conta para
    // {tipo:'cartao',...}, o que fazia a seção "Cartões desta conta" (com o
    // próprio cartão clicado) sumir da tela na mesma hora.
    expect(screen.getByRole('button', { name: 'Cartão Nubank' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conta corrente' })).toHaveClass('bg-accent')
  })

  it('abre e fecha o painel de categorias, mostrando o % de gastos', () => {
    const alimentacao = categoria({ id: 'cat-alimentacao', nome: 'Alimentação' })
    const transporte = categoria({ id: 'cat-transporte', nome: 'Transporte' })
    renderView({
      transacoesIniciais: [
        transacao({
          id: 'a',
          valor: 7500,
          category: alimentacao,
          categoryId: alimentacao.id,
        }),
        transacao({
          id: 'b',
          valor: 2500,
          category: transporte,
          categoryId: transporte.id,
        }),
      ],
      categorias: [alimentacao, transporte],
    })

    expect(screen.queryByText('75% dos gastos')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Categorias e regras' }))

    expect(screen.getByText('75% dos gastos')).toBeInTheDocument()
    expect(screen.getByText('25% dos gastos')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Categorias e regras' }))
    expect(screen.queryByText('75% dos gastos')).not.toBeInTheDocument()
  })

  it('filtra por período', () => {
    renderView({
      transacoesIniciais: [
        transacao({ id: 'antes', descricao: 'Antes', data: new Date('2026-07-01') }),
        transacao({ id: 'meio', descricao: 'Meio', data: new Date('2026-07-15') }),
        transacao({ id: 'depois', descricao: 'Depois', data: new Date('2026-07-31') }),
      ],
      categorias: [categoria()],
    })

    fireEvent.change(screen.getByLabelText('Data de início'), {
      target: { value: '2026-07-10' },
    })
    fireEvent.change(screen.getByLabelText('Data de fim'), {
      target: { value: '2026-07-20' },
    })

    expect(screen.getByText('Meio')).toBeInTheDocument()
    expect(screen.queryByText('Antes')).not.toBeInTheDocument()
    expect(screen.queryByText('Depois')).not.toBeInTheDocument()
  })
})
