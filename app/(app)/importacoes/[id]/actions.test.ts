import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/transactions', () => ({ recategorize: vi.fn() }))
vi.mock('@/lib/db/imports', () => ({ deleteImportRow: vi.fn(), confirmImport: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { recategorize } from '@/lib/db/transactions'
import { deleteImportRow, confirmImport } from '@/lib/db/imports'
import { auth } from '@/lib/auth'
import { recategorizarLinha, excluirLinha, confirmarImportacao } from './actions'

describe('actions da revisão de importação', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('recategorizarLinha recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    expect(await recategorizarLinha('tx-1', 'cat-1')).toEqual({
      ok: false,
      error: 'Sessão expirada.',
    })
    expect(recategorize).not.toHaveBeenCalled()
  })

  it('recategorizarLinha usa o userId da sessão', async () => {
    vi.mocked(recategorize).mockResolvedValue(true)

    expect(await recategorizarLinha('tx-1', 'cat-1')).toEqual({ ok: true })
    expect(recategorize).toHaveBeenCalledWith('tx-1', 'u1', 'cat-1')
  })

  it('recategorizarLinha devolve erro quando o banco recusa', async () => {
    vi.mocked(recategorize).mockResolvedValue(false)

    expect(await recategorizarLinha('tx-1', 'cat-1')).toEqual({
      ok: false,
      error: 'Não foi possível recategorizar.',
    })
  })

  it('excluirLinha recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    expect(await excluirLinha('tx-1')).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(deleteImportRow).not.toHaveBeenCalled()
  })

  it('excluirLinha devolve erro quando a linha não é do usuário', async () => {
    vi.mocked(deleteImportRow).mockResolvedValue(false)

    expect(await excluirLinha('tx-1')).toEqual({
      ok: false,
      error: 'Não foi possível excluir a linha.',
    })
  })

  it('excluirLinha usa o userId da sessão', async () => {
    vi.mocked(deleteImportRow).mockResolvedValue(true)

    expect(await excluirLinha('tx-1')).toEqual({ ok: true })
    expect(deleteImportRow).toHaveBeenCalledWith('tx-1', 'u1')
  })

  it('confirmarImportacao recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    expect(await confirmarImportacao('imp-1')).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(confirmImport).not.toHaveBeenCalled()
  })

  it('confirmarImportacao devolve erro quando o import já foi confirmado', async () => {
    vi.mocked(confirmImport).mockResolvedValue(false)

    expect(await confirmarImportacao('imp-1')).toEqual({
      ok: false,
      error: 'Esta importação não está aguardando revisão.',
    })
  })

  it('confirmarImportacao usa o userId da sessão', async () => {
    vi.mocked(confirmImport).mockResolvedValue(true)

    expect(await confirmarImportacao('imp-1')).toEqual({ ok: true })
    expect(confirmImport).toHaveBeenCalledWith('imp-1', 'u1')
  })
})
