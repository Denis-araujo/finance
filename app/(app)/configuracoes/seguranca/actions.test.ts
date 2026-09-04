import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/users', () => ({
  findPasswordHash: vi.fn(),
  updatePassword: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))

import bcrypt from 'bcryptjs'
import { findPasswordHash, updatePassword } from '@/lib/db/users'
import { auth } from '@/lib/auth'
import { alterarSenha } from './actions'

let hashDaSenhaAtual: string

const VALIDO = {
  senhaAtual: 'senha-antiga-123',
  novaSenha: 'senha-nova-4567',
  confirmacao: 'senha-nova-4567',
}

beforeEach(async () => {
  vi.clearAllMocks()
  hashDaSenhaAtual = await bcrypt.hash('senha-antiga-123', 4)
  vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(findPasswordHash).mockResolvedValue(hashDaSenhaAtual)
  vi.mocked(updatePassword).mockResolvedValue({} as never)
})

describe('alterarSenha', () => {
  it('grava um hash novo, diferente da senha em texto', async () => {
    const result = await alterarSenha(VALIDO)

    expect(result).toEqual({ ok: true })
    const [userId, hashNovo] = vi.mocked(updatePassword).mock.calls[0]
    expect(userId).toBe('user-1')
    expect(hashNovo).not.toBe('senha-nova-4567')
    expect(await bcrypt.compare('senha-nova-4567', hashNovo)).toBe(true)
    expect(hashNovo.startsWith('$2b$12$')).toBe(true)
  })

  it('recusa senha atual errada', async () => {
    const result = await alterarSenha({ ...VALIDO, senhaAtual: 'chute-errado' })

    expect(result).toEqual({ ok: false, error: 'Senha atual incorreta.' })
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('recusa confirmação divergente', async () => {
    const result = await alterarSenha({ ...VALIDO, confirmacao: 'outra-coisa-9' })

    expect(result).toEqual({
      ok: false,
      error: 'A confirmação não confere com a nova senha.',
    })
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('recusa nova senha curta demais', async () => {
    const result = await alterarSenha({
      ...VALIDO,
      novaSenha: 'curta',
      confirmacao: 'curta',
    })

    expect(result).toEqual({
      ok: false,
      error: 'A nova senha precisa ter ao menos 8 caracteres.',
    })
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('recusa conta sem senha, mesmo com dados válidos', async () => {
    // Conta criada pelo Google. O formulário nem aparece nesse caso — esta
    // recusa é para a chamada direta à ação.
    vi.mocked(findPasswordHash).mockResolvedValue(null)

    const result = await alterarSenha(VALIDO)

    expect(result).toEqual({
      ok: false,
      error: 'Sua conta entra pelo Google e não tem senha para alterar.',
    })
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('recusa sem sessão', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const result = await alterarSenha(VALIDO)

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(findPasswordHash).not.toHaveBeenCalled()
  })
})
