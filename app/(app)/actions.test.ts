import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/auth', () => ({ signOut: vi.fn() }))

import { signOut } from '@/lib/auth'
import { sair } from './actions'

describe('sair', () => {
  it('chama signOut redirecionando para o login', async () => {
    await sair()

    expect(signOut).toHaveBeenCalledWith({ redirectTo: '/login' })
  })
})
