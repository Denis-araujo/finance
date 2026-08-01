import { prisma } from './client'

/**
 * Tradução dos campos em português do schema para o domínio em inglês —
 * mesmo papel de `lib/db/creditCards.ts` no Sub-projeto 4.
 */
export interface GoalRow {
  id: string
  name: string
  icon: string | null
  targetAmount: number
  currentAmount: number
  deadline: Date | null
  completed: boolean
  createdAt: Date
}

export interface ContributionRow {
  goalId: string
  amount: number
  date: Date
}

export interface NewGoal {
  userId: string
  name: string
  targetAmount: number
  deadline: Date | null
}

export async function listGoals(userId: string): Promise<GoalRow[]> {
  const goals = await prisma.goal.findMany({
    where: { userId },
    // Concluídas por último; entre as demais, a mais antiga primeiro.
    orderBy: [{ concluida: 'asc' }, { criadoEm: 'asc' }],
  })

  return goals.map((goal) => ({
    id: goal.id,
    name: goal.nome,
    icon: goal.icone,
    targetAmount: goal.valorAlvo,
    currentAmount: goal.valorAtual,
    deadline: goal.prazo,
    completed: goal.concluida,
    createdAt: goal.criadoEm,
  }))
}

/**
 * Aportes do usuário a partir de `from`. A janela é obrigatória porque o
 * único consumidor é a série de 6 meses — carregar o ledger inteiro cresceria
 * com a idade da conta sem nunca ser usado.
 */
export async function listContributions(
  userId: string,
  from: Date,
): Promise<ContributionRow[]> {
  const contributions = await prisma.goalContribution.findMany({
    where: { goal: { userId }, data: { gte: from } },
    orderBy: { data: 'asc' },
  })

  return contributions.map((contribution) => ({
    goalId: contribution.goalId,
    amount: contribution.valor,
    date: contribution.data,
  }))
}

export async function createGoal(data: NewGoal): Promise<void> {
  await prisma.goal.create({
    data: {
      userId: data.userId,
      nome: data.name,
      valorAlvo: data.targetAmount,
      prazo: data.deadline,
    },
  })
}

/**
 * Devolve false quando a meta não pertence ao usuário — mesma checagem de
 * posse de `createCreditCard`: sem ela, uma chamada direta à Server Action
 * moveria o acumulado da meta de outra pessoa.
 *
 * Forma de array do `$transaction` para que o insert do aporte e o
 * incremento de `valorAtual` sejam atômicos, como em `createTransaction`.
 */
export async function addContribution(data: {
  userId: string
  goalId: string
  amount: number
  date: Date
}): Promise<boolean> {
  const owns = await prisma.goal.count({ where: { id: data.goalId, userId: data.userId } })
  if (owns === 0) return false

  await prisma.$transaction([
    prisma.goalContribution.create({
      data: { goalId: data.goalId, valor: data.amount, data: data.date },
    }),
    prisma.goal.update({
      where: { id: data.goalId },
      data: { valorAtual: { increment: data.amount } },
    }),
  ])

  return true
}

export async function completeGoal(userId: string, goalId: string): Promise<boolean> {
  const updated = await prisma.goal.updateMany({
    where: { id: goalId, userId },
    data: { concluida: true },
  })

  return updated.count > 0
}
