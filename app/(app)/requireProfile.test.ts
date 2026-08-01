import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('next/navigation', () => ({
  redirect: vi.fn((destino: string) => {
    throw new Error(`REDIRECT:${destino}`)
  }),
}))
vi.mock('@/lib/db/users', () => ({ userExists: vi.fn() }))

import { userExists } from '@/lib/db/users'
import { requireProfile } from './requireProfile'
import type { UserProfile } from '@prisma/client'

function perfil(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    userId: 'user-1',
    nome: 'Rafael',
    pais: 'BR',
    moedaBase: 'BRL',
    objetivo: 'ORGANIZAR',
    recebeSalarioFixo: false,
    salarioAproximado: null,
    diaPagamento: null,
    onboardingConcluido:
      overrides.onboardingConcluido !== undefined ? overrides.onboardingConcluido : true,
    ...overrides,
  } as UserProfile
}

describe('requireProfile', () => {
  beforeEach(() => {
    vi.mocked(userExists).mockReset()
  })

  it('devolve o perfil quando o onboarding está concluído', async () => {
    const p = perfil()

    await expect(requireProfile('user-1', p)).resolves.toBe(p)
    expect(userExists).not.toHaveBeenCalled()
  })

  it('não consulta o banco no caminho feliz', async () => {
    await requireProfile('user-1', perfil())

    expect(userExists).not.toHaveBeenCalled()
  })

  it('manda para o onboarding quando falta perfil e o usuário existe', async () => {
    vi.mocked(userExists).mockResolvedValue(true)

    await expect(requireProfile('user-1', null)).rejects.toThrow('REDIRECT:/boas-vindas')
  })

  it('manda para o onboarding quando o perfil existe mas o onboarding não terminou', async () => {
    vi.mocked(userExists).mockResolvedValue(true)

    await expect(
      requireProfile('user-1', perfil({ onboardingConcluido: false }))
    ).rejects.toThrow('REDIRECT:/boas-vindas')
  })

  // O caso que o `profile!` escondia: sem perfil porque a conta sumiu, não
  // porque o onboarding está pendente.
  it('encerra a sessão quando o usuário não existe mais', async () => {
    vi.mocked(userExists).mockResolvedValue(false)

    await expect(requireProfile('user-1', null)).rejects.toThrow(
      'REDIRECT:/api/sessao-invalida'
    )
  })
})
