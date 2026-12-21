import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { findOrCreateMerchant } from './merchants'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/merchants (integração)', () => {
  let userA: string
  let userB: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `merch-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `merch-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('cria o merchant e devolve o id', async () => {
    const id = await findOrCreateMerchant({ userId: userA, merchantKey: 'ifood', nomeExibicao: 'IFD*IFOOD' })
    const m = await prisma.merchant.findUniqueOrThrow({ where: { id } })
    expect(m).toMatchObject({ userId: userA, merchantKey: 'ifood', nomeExibicao: 'IFD*IFOOD' })
  })

  it('chamada repetida devolve o mesmo id e não troca o nomeExibicao', async () => {
    const a = await findOrCreateMerchant({ userId: userA, merchantKey: 'uber', nomeExibicao: 'UBER' })
    const b = await findOrCreateMerchant({ userId: userA, merchantKey: 'uber', nomeExibicao: 'Uber outro' })
    expect(b).toBe(a)
    expect((await prisma.merchant.findUniqueOrThrow({ where: { id: a } })).nomeExibicao).toBe('UBER')
  })

  it('usuários diferentes com a mesma chave ganham merchants diferentes', async () => {
    const a = await findOrCreateMerchant({ userId: userA, merchantKey: 'netflix com', nomeExibicao: 'NETFLIX.COM' })
    const b = await findOrCreateMerchant({ userId: userB, merchantKey: 'netflix com', nomeExibicao: 'NETFLIX.COM' })
    expect(b).not.toBe(a)
  })

  it('chamadas concorrentes com a mesma chave criam um registro só', async () => {
    const input = { userId: userA, merchantKey: 'padaria sao jose', nomeExibicao: 'Padaria' }
    const ids = await Promise.all(Array.from({ length: 5 }, () => findOrCreateMerchant(input)))
    expect(new Set(ids).size).toBe(1)
    expect(await prisma.merchant.count({ where: { userId: userA, merchantKey: 'padaria sao jose' } })).toBe(1)
  })

  it('apagar o usuário apaga os merchants dele', async () => {
    const temp = await prisma.user.create({ data: { email: `merch-tmp-${Date.now()}@exemplo.com` } })
    await findOrCreateMerchant({ userId: temp.id, merchantKey: 'x', nomeExibicao: 'X' })
    await prisma.user.delete({ where: { id: temp.id } })
    expect(await prisma.merchant.count({ where: { userId: temp.id } })).toBe(0)
  })
})
