import { describe, it, expect, afterAll } from 'vitest'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { createUserWithPassword } from './create-user'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/users.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

// Junta os ids conforme são criados em vez de apagar por prefixo de e-mail:
// os testes rodam em paralelo com outros arquivos no mesmo banco, e um
// deleteMany por padrão de e-mail pode levar junto o usuário de outro teste.
const criados: string[] = []

function emailUnico() {
  return `create-user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: criados } } })
  await prisma.$disconnect()
})

describe('createUserWithPassword (integração)', () => {
  it('cria o usuário guardando um hash, nunca a senha em texto', async () => {
    const email = emailUnico()
    const criado = await createUserWithPassword(email, 'senha-de-teste-123')
    criados.push(criado.id)

    const gravado = await prisma.user.findUniqueOrThrow({ where: { id: criado.id } })
    expect(gravado.email).toBe(email)
    expect(gravado.passwordHash).not.toBe('senha-de-teste-123')
    expect(await bcrypt.compare('senha-de-teste-123', gravado.passwordHash!)).toBe(true)
  })

  // O custo tem que bater com o de app/(auth)/actions.ts: é contra esse hash
  // que o provider Credentials compara no login.
  it('usa custo 12, o mesmo da Server Action de cadastro', async () => {
    const criado = await createUserWithPassword(emailUnico(), 'senha-de-teste-123')
    criados.push(criado.id)

    const gravado = await prisma.user.findUniqueOrThrow({ where: { id: criado.id } })
    expect(gravado.passwordHash).toMatch(/^\$2[aby]\$12\$/)
  })

  it('recusa e-mail já cadastrado', async () => {
    const email = emailUnico()
    const criado = await createUserWithPassword(email, 'senha-de-teste-123')
    criados.push(criado.id)

    await expect(createUserWithPassword(email, 'outra-senha-123')).rejects.toThrow(
      `Já existe um usuário com o e-mail ${email}.`,
    )
  })

  it('recusa senha curta demais', async () => {
    await expect(createUserWithPassword(emailUnico(), 'curta')).rejects.toThrow(
      'A senha precisa ter ao menos 8 caracteres.',
    )
  })

  it('recusa e-mail inválido', async () => {
    await expect(createUserWithPassword('nao-e-email', 'senha-de-teste-123')).rejects.toThrow(
      'E-mail inválido.',
    )
  })
})
