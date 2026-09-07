import './load-env'

import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { findUserByEmail, createUser } from '../lib/db/user'
import { prisma } from '../lib/db/client'

/**
 * Cria conta fora da interface.
 *
 * A tela de login deixou de oferecer cadastro em 2026-09-04 (ver o spec da
 * Fundação), e o `prisma/seed.ts` nunca criou usuário — ele exige um e-mail
 * já existente para semear dados nele. Sem este script não há como entrar
 * no app.
 *
 * A validação é a mesma da Server Action `cadastrar` (`app/(auth)/actions.ts`),
 * que continua no código: as duas portas precisam aceitar exatamente as
 * mesmas senhas, senão o login aceita conta criada por uma e recusa a da
 * outra. Já o custo do bcrypt aqui só acompanha o dela por consistência —
 * não é exigência de login, já que o bcrypt lê o custo do próprio hash.
 */
const schema = z.object({
  email: z.string().email({ message: 'E-mail inválido.' }),
  password: z
    .string()
    .min(8, { message: 'A senha precisa ter ao menos 8 caracteres.' }),
})

export async function createUserWithPassword(email: string, password: string) {
  const parsed = schema.safeParse({ email, password })
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0].message)
  }

  const existente = await findUserByEmail(parsed.data.email)
  if (existente) {
    throw new Error(`Já existe um usuário com o e-mail ${parsed.data.email}.`)
  }

  return createUser({
    email: parsed.data.email,
    passwordHash: await bcrypt.hash(parsed.data.password, 12),
  })
}

async function main() {
  const [email, password] = process.argv.slice(2)
  if (!email || !password) {
    throw new Error('Uso: npm run db:create-user -- <email> <senha>')
  }

  const user = await createUserWithPassword(email, password)
  console.log(
    `Usuário criado: ${user.email} (${user.id}). Entre em /login e complete o onboarding.`,
  )
}

// Só roda como CLI quando o arquivo é o ponto de entrada do processo. Sem
// esta guarda, `main()` dispararia quando o teste importa a função, lendo
// process.argv do vitest e explodindo no "Uso:".
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
    .catch((erro: unknown) => {
      console.error(erro instanceof Error ? erro.message : erro)
      process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
}
