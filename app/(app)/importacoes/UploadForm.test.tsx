import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { UploadForm } from './UploadForm'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))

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

const cartao = {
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
}

function arquivoCsv() {
  return new File(['Data,Valor,Identificador,Descrição'], 'extrato.csv', { type: 'text/csv' })
}

describe('UploadForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', vi.fn())
  })

  it('lista as contas do usuário como destino de extrato', () => {
    render(<UploadForm contas={[conta()]} />)
    expect(screen.getByRole('button', { name: 'Conta corrente' })).toBeInTheDocument()
  })

  it('ao escolher fatura, lista os cartões em vez das contas', () => {
    render(<UploadForm contas={[conta({ creditCards: [cartao] })]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Fatura de cartão' }))

    expect(screen.getByRole('button', { name: 'Cartão Nubank' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conta corrente' })).not.toBeInTheDocument()
  })

  it('mantém o envio desabilitado enquanto não há destino e arquivo', () => {
    render(<UploadForm contas={[conta()]} />)
    expect(screen.getByRole('button', { name: 'Importar' })).toBeDisabled()
  })

  it('envia o arquivo e redireciona para a revisão', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, importId: 'imp-1', resumo: { importadas: 2, duplicadas: 0, malformadas: 0 } }),
    } as Response)

    render(<UploadForm contas={[conta()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.change(screen.getByLabelText('Arquivo CSV'), {
      target: { files: [arquivoCsv()] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Importar' }))

    await waitFor(() => expect(push).toHaveBeenCalledWith('/importacoes/imp-1'))
  })

  it('inclui as contagens de duplicadas/malformadas na URL de redirecionamento', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        importId: 'imp-2',
        resumo: { importadas: 5, duplicadas: 3, malformadas: 1 },
      }),
    } as Response)

    render(<UploadForm contas={[conta()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.change(screen.getByLabelText('Arquivo CSV'), {
      target: { files: [arquivoCsv()] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Importar' }))

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/importacoes/imp-2?duplicadas=3&malformadas=1'),
    )
  })

  it('mostra o erro devolvido pelo servidor sem redirecionar', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, error: 'Este arquivo não parece um extrato do Nubank.' }),
    } as Response)

    render(<UploadForm contas={[conta()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.change(screen.getByLabelText('Arquivo CSV'), {
      target: { files: [arquivoCsv()] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Importar' }))

    await waitFor(() =>
      expect(screen.getByText('Este arquivo não parece um extrato do Nubank.')).toBeInTheDocument(),
    )
    expect(push).not.toHaveBeenCalled()
  })

  it('avisa quando o usuário escolhe fatura sem ter cartão cadastrado', () => {
    render(<UploadForm contas={[conta()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Fatura de cartão' }))

    expect(screen.getByText('Nenhum cartão cadastrado.')).toBeInTheDocument()
  })
})
