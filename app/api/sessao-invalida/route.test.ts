import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/auth', () => ({ signOut: vi.fn() }))

import { signOut } from '@/lib/auth'
import { GET } from './route'

describe('GET /api/sessao-invalida', () => {
  it('encerra a sessão e manda para o login', async () => {
    await GET()

    expect(signOut).toHaveBeenCalledWith({ redirectTo: '/login' })
  })
})
