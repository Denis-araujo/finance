'use server'

import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@/lib/db/client'

export type Resultado = { ok: true } | { ok: false; error: string }

const schema = z.object({
  email: z.string().email({ message: 'E-mail inválido.' }),
  password: z
    .string()
    .min(8, { message: 'A senha precisa ter ao menos 8 caracteres.' }),
})

export async function cadastrar(formData: FormData): Promise<Resultado> {
  const parsed = schema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message }
  }

  const { email, password } = parsed.data

  const existente = await prisma.user.findUnique({ where: { email } })
  if (existente) {
    return { ok: false, error: 'Este e-mail já está cadastrado.' }
  }

  await prisma.user.create({
    data: { email, passwordHash: await bcrypt.hash(password, 12) },
  })

  return { ok: true }
}
