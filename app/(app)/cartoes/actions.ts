'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { createCreditCard } from '@/lib/db/creditCards'
import { parseMoney } from '@/lib/finance/money'

export type ActionResult = { ok: true } | { ok: false; error: string }

const newCardSchema = z.object({
  name: z.string().trim().min(1, { message: 'Informe um nome para o cartão.' }),
  brand: z.string().trim(),
  accountId: z.string().min(1, { message: 'Escolha a conta vinculada.' }),
  limit: z.string().min(1, { message: 'Informe um limite.' }),
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  currency: z.enum(['BRL', 'USD', 'EUR', 'GBP']),
})

export type NewCardData = z.infer<typeof newCardSchema>

export async function addCreditCard(data: NewCardData): Promise<ActionResult> {
  const session = await auth()
  if (!session?.user?.id) {
    return { ok: false, error: 'Sessão expirada.' }
  }

  const parsed = newCardSchema.safeParse(data)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message }
  }

  // Valida no servidor, e não só no <input>: os dias chegam como número da
  // interface, mas uma chamada direta à ação poderia mandar 0 ou 99.
  const limit = parseMoney(parsed.data.limit, parsed.data.currency)
  if (limit === null || limit <= 0) {
    return { ok: false, error: 'Informe um limite maior que zero.' }
  }

  const created = await createCreditCard({
    userId: session.user.id,
    accountId: parsed.data.accountId,
    name: parsed.data.name,
    brand: parsed.data.brand === '' ? null : parsed.data.brand,
    limit,
    closingDay: parsed.data.closingDay,
    dueDay: parsed.data.dueDay,
  })

  if (!created) {
    return { ok: false, error: 'Conta não encontrada.' }
  }

  revalidatePath('/cartoes')
  return { ok: true }
}
