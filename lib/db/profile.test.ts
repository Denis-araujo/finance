import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { getProfile, updateProfile } from './profile'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/budgets.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/profile (integração)', () => {
  let userId: string

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { email: `profile-${Date.now()}@exemplo.com` },
    })
    userId = user.id
  })

  beforeEach(async () => {
    await prisma.userProfile.deleteMany({ where: { userId } })
    await prisma.userProfile.create({
      data: {
        userId,
        nome: 'Rafael',
        pais: 'BR',
        moedaBase: 'BRL',
        objetivo: 'ORGANIZAR',
        recebeSalarioFixo: true,
        salarioAproximado: 980_000,
        diaPagamento: 'Dia 5',
        onboardingConcluido: true,
      },
    })
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.$disconnect()
  })

  it('atualiza os campos editáveis', async () => {
    await updateProfile(userId, {
      nome: 'Rafael Silva',
      pais: 'PT',
      objetivo: 'INVESTIR',
      recebeSalarioFixo: true,
      salarioAproximado: 1_200_000,
      diaPagamento: 'Dia 10',
    })

    const perfil = await getProfile(userId)
    expect(perfil).toMatchObject({
      nome: 'Rafael Silva',
      pais: 'PT',
      objetivo: 'INVESTIR',
      salarioAproximado: 1_200_000,
      diaPagamento: 'Dia 10',
    })
  })

  it('preserva moeda base e onboarding concluído', async () => {
    await updateProfile(userId, {
      nome: 'Rafael Silva',
      pais: 'US',
      objetivo: 'ECONOMIZAR',
      recebeSalarioFixo: false,
      salarioAproximado: null,
      diaPagamento: null,
    })

    const perfil = await getProfile(userId)
    // A moeda é travada na tela porque trocá-la re-rotularia todos os
    // valores sem converter nada. Se ela puder mudar por aqui, a trava da
    // tela é decoração.
    expect(perfil?.moedaBase).toBe('BRL')
    expect(perfil?.onboardingConcluido).toBe(true)
  })

  it('grava nulo no salário e no dia de pagamento', async () => {
    await updateProfile(userId, {
      nome: 'Rafael',
      pais: 'BR',
      objetivo: 'ORGANIZAR',
      recebeSalarioFixo: false,
      salarioAproximado: null,
      diaPagamento: null,
    })

    const perfil = await getProfile(userId)
    expect(perfil?.salarioAproximado).toBeNull()
    expect(perfil?.diaPagamento).toBeNull()
  })
})
