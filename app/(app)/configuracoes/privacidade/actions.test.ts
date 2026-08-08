import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/users', () => ({ deleteUser: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn(), signOut: vi.fn() }))

import { deleteUser } from '@/lib/db/users'
import { auth, signOut } from '@/lib/auth'
import { excluirConta } from './actions'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(auth).mockResolvedValue({
    user: { id: 'user-1', email: 'rafael@exemplo.com' },
  } as never)
  vi.mocked(deleteUser).mockResolvedValue({} as never)
  vi.mocked(signOut).mockResolvedValue(undefined as never)
})

describe('excluirConta', () => {
  it('apaga o usuário e só então desloga', async () => {
    const ordem: string[] = []
    // `deleteUser` retorna o tipo encadeável do Prisma (`Prisma__UserClient`),
    // não uma Promise simples — o cast final é só para o `mockImplementation`
    // aceitar a função de teste, sem mudar o comportamento observado.
    vi.mocked(deleteUser).mockImplementation((async () => {
      ordem.push('delete')
      return {} as never
    }) as never)
    vi.mocked(signOut).mockImplementation((async () => {
      ordem.push('signOut')
      return undefined as never
    }) as never)

    await excluirConta('rafael@exemplo.com')

    expect(deleteUser).toHaveBeenCalledWith('user-1')
    // Invertida, a ação perderia a sessão antes de saber quem apagar.
    expect(ordem).toEqual(['delete', 'signOut'])
  })

  it('aceita o e-mail com espaços e caixa diferente', async () => {
    await excluirConta('  RAFAEL@Exemplo.com ')

    expect(deleteUser).toHaveBeenCalledWith('user-1')
  })

  it('recusa confirmação divergente', async () => {
    const result = await excluirConta('outro@exemplo.com')

    expect(result).toEqual({
      ok: false,
      error: 'Digite seu e-mail exatamente como aparece acima.',
    })
    expect(deleteUser).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })

  it('recusa confirmação vazia', async () => {
    const result = await excluirConta('')

    expect(result).toEqual({
      ok: false,
      error: 'Digite seu e-mail exatamente como aparece acima.',
    })
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it('recusa sem sessão', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const result = await excluirConta('rafael@exemplo.com')

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it('recusa sessão sem e-mail', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never)

    const result = await excluirConta('')

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(deleteUser).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })

  it('recusa sessão sem id', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { email: 'rafael@exemplo.com' },
    } as never)

    const result = await excluirConta('rafael@exemplo.com')

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(deleteUser).not.toHaveBeenCalled()
  })
})
