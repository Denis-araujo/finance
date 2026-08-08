import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { userExists, hasPassword, findPasswordHash, updatePassword, deleteUser } from './users'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/budgets.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/users (integração)', () => {
  let userId: string

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { email: `users-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com` },
    })
    userId = user.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.$disconnect()
  })

  it('confirma um usuário existente', async () => {
    expect(await userExists(userId)).toBe(true)
  })

  it('nega um id que não existe', async () => {
    expect(await userExists('cmnaoexisteaaaaaaaaaaaaaa')).toBe(false)
  })

  // O caso que motivou a função: o JWT continua válido depois que o usuário
  // some do banco, então quem lê a sessão precisa poder checar isso.
  it('nega um usuário que existia e foi apagado', async () => {
    const efemero = await prisma.user.create({
      data: { email: `users-efemero-${Date.now()}@exemplo.com` },
    })
    expect(await userExists(efemero.id)).toBe(true)

    await prisma.user.delete({ where: { id: efemero.id } })
    expect(await userExists(efemero.id)).toBe(false)
  })
})

describe('hasPassword', () => {
  const criados: string[] = []

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: criados } } })
  })

  it('é verdadeiro para conta com senha', async () => {
    const user = await prisma.user.create({
      data: { email: `senha-${Date.now()}@exemplo.com`, passwordHash: 'hash-qualquer' },
    })
    criados.push(user.id)

    expect(await hasPassword(user.id)).toBe(true)
  })

  it('é falso para conta criada pelo Google', async () => {
    const user = await prisma.user.create({
      data: { email: `google-${Date.now()}@exemplo.com` },
    })
    criados.push(user.id)

    expect(await hasPassword(user.id)).toBe(false)
  })

  it('é falso para usuário inexistente', async () => {
    expect(await hasPassword('nao-existe')).toBe(false)
  })
})

describe('findPasswordHash', () => {
  const criados: string[] = []

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: criados } } })
  })

  it('devolve o hash gravado', async () => {
    const user = await prisma.user.create({
      data: { email: `hash-${Date.now()}@exemplo.com`, passwordHash: 'hash-guardado' },
    })
    criados.push(user.id)

    expect(await findPasswordHash(user.id)).toBe('hash-guardado')
  })

  it('devolve null para conta sem senha', async () => {
    const user = await prisma.user.create({
      data: { email: `sem-hash-${Date.now()}@exemplo.com` },
    })
    criados.push(user.id)

    expect(await findPasswordHash(user.id)).toBeNull()
  })
})

describe('updatePassword', () => {
  const criados: string[] = []

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: criados } } })
  })

  it('troca o hash', async () => {
    const user = await prisma.user.create({
      data: { email: `troca-${Date.now()}@exemplo.com`, passwordHash: 'hash-velho' },
    })
    criados.push(user.id)

    await updatePassword(user.id, 'hash-novo')

    expect(await findPasswordHash(user.id)).toBe('hash-novo')
  })
})

describe('deleteUser', () => {
  it('apaga o usuário e o domínio dele em cascata', async () => {
    const user = await prisma.user.create({
      data: { email: `apaga-${Date.now()}@exemplo.com`, passwordHash: 'hash' },
    })
    const conta = await prisma.account.create({
      data: {
        userId: user.id,
        nome: 'Conta corrente',
        tipo: 'CORRENTE',
        moeda: 'BRL',
        saldoAtual: 100_000,
      },
    })
    await prisma.transaction.create({
      data: {
        userId: user.id,
        accountId: conta.id,
        data: new Date('2026-08-01T00:00:00Z'),
        valor: 5_000,
        descricao: 'Café',
        tipo: 'DESPESA',
      },
    })

    await deleteUser(user.id)

    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull()
    // O cascade do schema é o que torna a exclusão uma chamada só. Se
    // alguém tirar o onDelete: Cascade, este teste é quem avisa.
    expect(await prisma.account.count({ where: { userId: user.id } })).toBe(0)
    expect(await prisma.transaction.count({ where: { userId: user.id } })).toBe(0)
  })
})
