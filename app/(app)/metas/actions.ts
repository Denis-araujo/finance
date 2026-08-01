'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { createGoal, addContribution, completeGoal } from '@/lib/db/goals'
import { setBudgetLimit } from '@/lib/db/budgets'
import { parseMoney } from '@/lib/finance/money'
import { startOfMonth } from '@/lib/finance/period'
import { todayLocal } from '@/lib/utils/todayLocal'

export type ActionResult = { ok: true } | { ok: false; error: string }

const currencySchema = z.enum(['BRL', 'USD', 'EUR', 'GBP'])

const newGoalSchema = z.object({
  name: z.string().trim().min(1, { message: 'Informe um nome para a meta.' }),
  targetAmount: z.string().min(1, { message: 'Informe um valor maior que zero.' }),
  // Vazio = meta sem prazo; o resto vem de <input type="month">. Mês em
  // intervalo fechado (01–12): sem isso "2026-13" passaria na regex e
  // rolaria para jan/2027 dentro do Date.UTC de parseMonth.
  deadline: z.union([
    z.literal(''),
    z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Informe um prazo válido.' }),
  ]),
  currency: currencySchema,
})

const contributionSchema = z.object({
  goalId: z.string().min(1, { message: 'Meta não informada.' }),
  amount: z.string().min(1, { message: 'Informe um valor maior que zero.' }),
  // Mesmo cuidado do deadline acima: mês (01–12) e dia (01–31) em intervalo
  // fechado, para não rolar para um dia/mês adjacente.
  date: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, {
    message: 'Informe uma data válida.',
  }),
  currency: currencySchema,
})

const budgetLimitSchema = z.object({
  categoryId: z.string().min(1, { message: 'Selecione uma categoria.' }),
  amount: z.string(),
  currency: currencySchema,
})

export type NewGoalData = z.infer<typeof newGoalSchema>
export type ContributionData = z.infer<typeof contributionSchema>
export type BudgetLimitData = z.infer<typeof budgetLimitSchema>

async function requireUserId(): Promise<string | null> {
  const session = await auth()
  return session?.user?.id ?? null
}

export async function addGoal(data: NewGoalData): Promise<ActionResult> {
  const userId = await requireUserId()
  if (!userId) return { ok: false, error: 'Sessão expirada.' }

  const parsed = newGoalSchema.safeParse(data)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  // Valida no servidor, e não só no <input>: uma chamada direta à ação
  // poderia mandar zero, negativo ou texto solto.
  const targetAmount = parseMoney(parsed.data.targetAmount, parsed.data.currency)
  if (targetAmount === null || targetAmount <= 0) {
    return { ok: false, error: 'Informe um valor maior que zero.' }
  }

  await createGoal({
    userId,
    name: parsed.data.name,
    targetAmount,
    deadline: parseMonth(parsed.data.deadline),
  })

  revalidatePath('/metas')
  return { ok: true }
}

export async function addGoalContribution(data: ContributionData): Promise<ActionResult> {
  const userId = await requireUserId()
  if (!userId) return { ok: false, error: 'Sessão expirada.' }

  const parsed = contributionSchema.safeParse(data)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const amount = parseMoney(parsed.data.amount, parsed.data.currency)
  if (amount === null || amount <= 0) {
    return { ok: false, error: 'Informe um valor maior que zero.' }
  }

  const date = new Date(`${parsed.data.date}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) {
    return { ok: false, error: 'Informe uma data válida.' }
  }
  // Aporte no futuro inflaria o ritmo de um mês que ainda não aconteceu.
  if (date > todayLocal()) {
    return { ok: false, error: 'A data do aporte não pode ser futura.' }
  }

  const added = await addContribution({ userId, goalId: parsed.data.goalId, amount, date })
  if (!added) return { ok: false, error: 'Meta não encontrada.' }

  revalidatePath('/metas')
  return { ok: true }
}

export async function finishGoal(goalId: string): Promise<ActionResult> {
  const userId = await requireUserId()
  if (!userId) return { ok: false, error: 'Sessão expirada.' }

  const completed = await completeGoal(userId, goalId)
  if (!completed) return { ok: false, error: 'Meta não encontrada.' }

  revalidatePath('/metas')
  return { ok: true }
}

export async function saveBudgetLimit(data: BudgetLimitData): Promise<ActionResult> {
  const userId = await requireUserId()
  if (!userId) return { ok: false, error: 'Sessão expirada.' }

  const parsed = budgetLimitSchema.safeParse(data)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  // Zero é entrada legítima — equivale a remover o limite, preservando o
  // histórico dos meses anteriores.
  const monthlyAmount = parseMoney(parsed.data.amount, parsed.data.currency)
  if (monthlyAmount === null || monthlyAmount < 0) {
    return { ok: false, error: 'Informe um valor válido.' }
  }

  const saved = await setBudgetLimit({
    userId,
    categoryId: parsed.data.categoryId,
    month: startOfMonth(todayLocal()),
    monthlyAmount,
  })
  if (!saved) return { ok: false, error: 'Categoria não encontrada.' }

  // O card "Orçamento do mês" do Dashboard lê os mesmos limites.
  revalidatePath('/metas')
  revalidatePath('/dashboard')
  return { ok: true }
}

/** `YYYY-MM` do <input type="month"> vira o primeiro dia do mês em UTC. */
function parseMonth(value: string): Date | null {
  if (value === '') return null

  const [year, month] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, 1))
}
