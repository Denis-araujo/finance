/**
 * Tipos declarados aqui, e não importados do Prisma, pela regra da Fundação:
 * lib/finance/ é puro. Isso também deixa o código novo em inglês sem
 * depender de renomear os campos do schema — a tradução mora em
 * lib/db/reports.ts.
 */
export type AccountType = 'CORRENTE' | 'POUPANCA' | 'INVESTIMENTO' | 'CARTEIRA'

export interface AccountBalance {
  name: string
  institution: string | null
  type: AccountType
  balance: number
}

export interface NetWorth {
  total: number
  invested: number
  savings: number
  available: number
  byInstitution: { label: string; amount: number }[]
}

/** "Disponível" é o dinheiro que dá para gastar hoje — não o investido. */
const AVAILABLE_TYPES: ReadonlySet<AccountType> = new Set<AccountType>(['CORRENTE', 'CARTEIRA'])

export function computeNetWorth(accounts: AccountBalance[]): NetWorth {
  let total = 0
  let invested = 0
  let savings = 0
  let available = 0

  // Map preserva a ordem de inserção, então o detalhamento sai na ordem em
  // que as contas vieram do banco (criadoEm asc) — estável entre renders.
  const byInstitution = new Map<string, number>()

  for (const account of accounts) {
    total += account.balance

    if (account.type === 'INVESTIMENTO') invested += account.balance
    if (account.type === 'POUPANCA') savings += account.balance

    if (AVAILABLE_TYPES.has(account.type)) {
      available += account.balance

      // O detalhamento fica sob o card "Saldo disponível" no design, então
      // só as contas que compõem esse saldo entram aqui.
      //
      // Conta sem instituição cai no próprio nome: agrupar por null criaria
      // um balde sem rótulo na interface.
      const label = account.institution ?? account.name
      byInstitution.set(label, (byInstitution.get(label) ?? 0) + account.balance)
    }
  }

  return {
    total,
    invested,
    savings,
    available,
    byInstitution: [...byInstitution].map(([label, amount]) => ({ label, amount })),
  }
}
