import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { Category } from '@prisma/client'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { NovaTransacaoModal } from './NovaTransacaoModal'
import { criarTransacao } from './actions'

vi.mock('./actions', () => ({
  criarTransacao: vi.fn(),
}))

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

describe('NovaTransacaoModal', () => {
  beforeEach(() => vi.clearAllMocks())

  it('não renderiza nada quando fechado', () => {
    const { container } = render(
      <NovaTransacaoModal
        aberto={false}
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('mostra os chips de categoria do tipo escolhido, receita inclusive', () => {
    const salario = categoria({ id: 'cat-2', nome: 'Salário', tipo: 'RECEITA' })
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria(), salario]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )
    expect(screen.getByText('Alimentação')).toBeInTheDocument()
    expect(screen.queryByText('Salário')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Receita' }))
    expect(screen.getByText('Salário')).toBeInTheDocument()
    expect(screen.queryByText('Alimentação')).not.toBeInTheDocument()
  })

  it('limpa a categoria escolhida ao trocar o tipo', async () => {
    vi.mocked(criarTransacao).mockResolvedValue({ ok: true })
    const salario = categoria({ id: 'cat-2', nome: 'Salário', tipo: 'RECEITA' })

    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria(), salario]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Ex: Mercado, Uber, Freela'), {
      target: { value: 'Freela' },
    })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '150,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Alimentação' }))
    fireEvent.click(screen.getByRole('button', { name: 'Receita' }))
    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() => expect(criarTransacao).toHaveBeenCalled())
    expect(criarTransacao).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'RECEITA', categoryId: null }),
    )
  })

  it('envia a categoria de receita quando o tipo é receita', async () => {
    vi.mocked(criarTransacao).mockResolvedValue({ ok: true })
    const salario = categoria({ id: 'cat-2', nome: 'Salário', tipo: 'RECEITA' })

    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria(), salario]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Ex: Mercado, Uber, Freela'), {
      target: { value: 'Salário de julho' },
    })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '5000,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Receita' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salário' }))
    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() => expect(criarTransacao).toHaveBeenCalled())
    expect(criarTransacao).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'RECEITA', categoryId: 'cat-2' }),
    )
  })

  it('usa a moeda da conta escolhida, não a moeda base do perfil', async () => {
    vi.mocked(criarTransacao).mockResolvedValue({ ok: true })
    const contaEmDolar = conta({ id: 'acc-2', nome: 'Conta US', moeda: 'USD' })

    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[contaEmDolar]}
        moedaBase="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Ex: Mercado, Uber, Freela'), {
      target: { value: 'Assinatura' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Conta US' }))
    // O placeholder acompanha a moeda efetiva: ponto decimal para USD.
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '150.00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() => expect(criarTransacao).toHaveBeenCalled())
    expect(criarTransacao).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'acc-2', moeda: 'USD' }),
    )
  })

  it('limpa o valor digitado ao trocar de conta para uma com moeda diferente', async () => {
    vi.mocked(criarTransacao).mockResolvedValue({ ok: true })
    const contaEmDolar = conta({ id: 'acc-2', nome: 'Conta US', moeda: 'USD' })

    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[conta(), contaEmDolar]}
        moedaBase="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Ex: Mercado, Uber, Freela'), {
      target: { value: 'Assinatura' },
    })
    // Usuário digita o valor em BRL (vírgula decimal) antes de escolher a conta.
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '150,00' } })
    // Só então escolhe uma conta em outra moeda: o valor antigo não pode ser
    // reaproveitado, senão "150,00" seria interpretado como 15000 em USD.
    fireEvent.click(screen.getByRole('button', { name: 'Conta US' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() => expect(criarTransacao).toHaveBeenCalled())
    expect(criarTransacao).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'acc-2', moeda: 'USD', valor: '' }),
    )
  })

  it('formata o valor com separador de milhar em tempo real', () => {
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    const campoValor = screen.getByPlaceholderText('0,00')
    fireEvent.change(campoValor, { target: { value: '1200' } })
    expect(campoValor).toHaveValue('1.200')

    fireEvent.change(campoValor, { target: { value: '1200,5' } })
    expect(campoValor).toHaveValue('1.200,5')
  })

  it('completa os centavos com zero ao sair do campo de valor', () => {
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    const campoValor = screen.getByPlaceholderText('0,00')
    fireEvent.change(campoValor, { target: { value: '1200' } })
    fireEvent.blur(campoValor)
    expect(campoValor).toHaveValue('1.200,00')
  })

  it('mostra sub-chips de cartão quando a conta selecionada tem cartão', () => {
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
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[contaComCartao]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    expect(screen.getByRole('button', { name: 'Cartão Nubank' })).toBeInTheDocument()
  })

  it('mantém o cartão selecionável e visível depois de clicar nele', async () => {
    vi.mocked(criarTransacao).mockResolvedValue({ ok: true })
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
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[contaComCartao]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cartão Nubank' }))

    // Antes do fix, escolher o cartão trocava o destino para 'cartao', o que
    // fazia a seção "Cartões desta conta" (com o próprio cartão clicado)
    // desaparecer da tela, parecendo que o clique não fez nada.
    expect(screen.getByRole('button', { name: 'Cartão Nubank' })).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Ex: Mercado, Uber, Freela'), {
      target: { value: 'Compra parcelada' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Alimentação' }))
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '100,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() => expect(criarTransacao).toHaveBeenCalled())
    expect(criarTransacao).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: null, creditCardId: 'card-1' }),
    )
  })

  it('mantém a conta destacada quando um cartão dela é selecionado', () => {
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
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[contaComCartao]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cartão Nubank' }))

    // O cartão pertence à conta — escolher o cartão não deveria "desmarcar"
    // visualmente a conta que o contém.
    expect(screen.getByRole('button', { name: 'Conta corrente' })).toHaveClass('bg-accent')
  })

  it('acusa erro quando nenhuma conta ou cartão é escolhido', () => {
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    expect(screen.getByText('Escolha uma conta ou um cartão.')).toBeInTheDocument()
    expect(criarTransacao).not.toHaveBeenCalled()
  })

  it('envia os dados corretos ao confirmar', async () => {
    vi.mocked(criarTransacao).mockResolvedValue({ ok: true })
    const onFechar = vi.fn()

    render(
      <NovaTransacaoModal
        aberto
        onFechar={onFechar}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Ex: Mercado, Uber, Freela'), {
      target: { value: 'Supermercado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Alimentação' }))
    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    // O valor é digitado depois de escolher a conta: selecionar a conta
    // limpa o campo (ver teste de troca de moeda acima).
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '150,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() => expect(onFechar).toHaveBeenCalled())

    expect(criarTransacao).toHaveBeenCalledWith(
      expect.objectContaining({
        descricao: 'Supermercado',
        valor: '150,00',
        tipo: 'DESPESA',
        categoryId: 'cat-1',
        accountId: 'acc-1',
        creditCardId: null,
        moeda: 'BRL',
      }),
    )
  })
})
