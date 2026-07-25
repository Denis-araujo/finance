import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/client', () => ({
  prisma: { userProfile: { upsert: vi.fn() } },
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { prisma } from '@/lib/db/client'
import { auth } from '@/lib/auth'
import { salvarPerfil } from './actions'

const dadosValidos = {
  nome: 'Rafael',
  pais: 'BR',
  moedaBase: 'BRL' as const,
  objetivo: 'ORGANIZAR' as const,
  recebeSalarioFixo: true,
  salarioAproximado: '5.000,00',
  diaPagamento: 'Dia 5',
}

describe('salvarPerfil', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const resultado = await salvarPerfil(dadosValidos)
    expect(resultado).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(prisma.userProfile.upsert).not.toHaveBeenCalled()
  })

  it('recusa nome vazio', async () => {
    const resultado = await salvarPerfil({ ...dadosValidos, nome: '  ' })
    expect(resultado.ok).toBe(false)
  })

  it('converte o salário para centavos', async () => {
    await salvarPerfil(dadosValidos)

    const args = vi.mocked(prisma.userProfile.upsert).mock.calls[0][0]
    expect(args.create.salarioAproximado).toBe(500000)
  })

  it('grava salário nulo quando a renda é variável', async () => {
    await salvarPerfil({
      ...dadosValidos,
      recebeSalarioFixo: false,
      salarioAproximado: '',
      diaPagamento: '',
    })

    const args = vi.mocked(prisma.userProfile.upsert).mock.calls[0][0]
    expect(args.create.salarioAproximado).toBeNull()
    expect(args.create.diaPagamento).toBeNull()
  })

  it('marca o onboarding como concluído', async () => {
    await salvarPerfil(dadosValidos)

    const args = vi.mocked(prisma.userProfile.upsert).mock.calls[0][0]
    expect(args.create.onboardingConcluido).toBe(true)
  })
})
