import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/user', () => ({
  findUserByEmail: vi.fn(),
  createUser: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ signIn: vi.fn() }))

import { findUserByEmail, createUser } from '@/lib/db/user'
import { cadastrar } from './actions'

function form(email: string, password: string) {
  const fd = new FormData()
  fd.set('email', email)
  fd.set('password', password)
  return fd
}

describe('cadastrar', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('rejeita e-mail inválido', async () => {
    const resultado = await cadastrar(form('nao-e-email', 'senha12345'))
    expect(resultado).toEqual({ ok: false, error: 'E-mail inválido.' })
  })

  it('rejeita senha com menos de 8 caracteres', async () => {
    const resultado = await cadastrar(form('a@b.com', 'curta'))
    expect(resultado).toEqual({
      ok: false,
      error: 'A senha precisa ter ao menos 8 caracteres.',
    })
  })

  it('rejeita e-mail já cadastrado', async () => {
    vi.mocked(findUserByEmail).mockResolvedValue({ id: 'u1' } as never)

    const resultado = await cadastrar(form('a@b.com', 'senha12345'))
    expect(resultado).toEqual({
      ok: false,
      error: 'Este e-mail já está cadastrado.',
    })
    expect(createUser).not.toHaveBeenCalled()
  })

  it('cria o usuário com a senha em hash, nunca em texto puro', async () => {
    vi.mocked(findUserByEmail).mockResolvedValue(null)
    vi.mocked(createUser).mockResolvedValue({ id: 'u1' } as never)

    const resultado = await cadastrar(form('a@b.com', 'senha12345'))

    expect(resultado).toEqual({ ok: true })
    const argumentos = vi.mocked(createUser).mock.calls[0][0]
    expect(argumentos.passwordHash).toBeTruthy()
    expect(argumentos.passwordHash).not.toBe('senha12345')
  })
})
