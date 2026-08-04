import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { UserProfile } from '@prisma/client'

// Mesma forma de mock de app/(app)/metas/actions.test.ts: vi.mock é içado
// para o topo, então os imports abaixo já chegam mockados.
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/db/profile', () => ({ getProfile: vi.fn() }))
vi.mock('@/lib/db/categories', () => ({ listCategories: vi.fn() }))
vi.mock('@/lib/db/goals', () => ({ listGoals: vi.fn(), listContributions: vi.fn() }))
vi.mock('@/lib/db/budgets', () => ({ currentBudgetLimits: vi.fn() }))
vi.mock('@/lib/db/creditCards', () => ({ listCreditCards: vi.fn() }))
vi.mock('@/lib/db/reports', () => ({ findTransactionsInRange: vi.fn() }))
// Fixa "hoje" para o cenário determinístico do teste: sem isso, o cálculo
// do ciclo de fatura dependeria da data real de execução do teste.
vi.mock('@/lib/utils/todayLocal', () => ({ todayLocal: () => new Date('2026-08-05T00:00:00Z') }))

import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { listCategories } from '@/lib/db/categories'
import { listGoals, listContributions } from '@/lib/db/goals'
import { currentBudgetLimits } from '@/lib/db/budgets'
import { listCreditCards } from '@/lib/db/creditCards'
import { findTransactionsInRange } from '@/lib/db/reports'
import type { ReportTransaction } from '@/lib/db/reports'
import type { Insight } from '@/lib/copilot/types'
import NortePage from './page'

function perfil(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    userId: 'user-1',
    nome: 'Rafael',
    pais: 'BR',
    moedaBase: 'BRL',
    objetivo: 'ORGANIZAR',
    recebeSalarioFixo: false,
    salarioAproximado: null,
    diaPagamento: null,
    onboardingConcluido:
      overrides.onboardingConcluido !== undefined ? overrides.onboardingConcluido : true,
    ...overrides,
  } as UserProfile
}

function reportTransaction(overrides: Partial<ReportTransaction> = {}): ReportTransaction {
  return {
    id: overrides.id ?? 'tx-1',
    date: overrides.date ?? new Date('2026-07-25T00:00:00Z'),
    amount: overrides.amount ?? 60_000,
    kind: overrides.kind ?? 'DESPESA',
    categoryId: overrides.categoryId !== undefined ? overrides.categoryId : null,
    description: overrides.description ?? 'Compra',
    categoryName: overrides.categoryName !== undefined ? overrides.categoryName : null,
    categoryColor: overrides.categoryColor !== undefined ? overrides.categoryColor : null,
    accountName: overrides.accountName !== undefined ? overrides.accountName : null,
    creditCardId: overrides.creditCardId !== undefined ? overrides.creditCardId : 'card-1',
  }
}

describe('NortePage', () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: 'user-1', email: 'rafael@exemplo.com' },
    } as never)
    vi.mocked(getProfile).mockResolvedValue(perfil())
    vi.mocked(listCategories).mockResolvedValue([])
    vi.mocked(listGoals).mockResolvedValue([])
    vi.mocked(listContributions).mockResolvedValue([])
    vi.mocked(currentBudgetLimits).mockResolvedValue([])
    vi.mocked(listCreditCards).mockResolvedValue([
      {
        id: 'card-1',
        name: 'Cartão Único',
        brand: null,
        accountId: 'acc-1',
        accountName: 'Conta Corrente',
        // Fecha dia 20: em 5 de agosto a fatura aberta começa em 21 de
        // julho — cruza a virada do mês.
        limit: 100_000,
        closingDay: 20,
        dueDay: 27,
      },
    ])
  })

  // Reproduz o bug relatado na revisão: uma compra de 25 de julho pertence
  // à fatura aberta (ciclo 21/jul–20/ago) de um cartão que fecha dia 20,
  // mas cai fora do recorte "mês atual" que currentMonthTx usa. Sem essa
  // compra, a fatura fica zerada e o insight de "perto do limite" nunca
  // aparece — o mesmo cartão, na tela /cartoes, mostraria 60% de uso.
  it('inclui no cartão uma compra do mês anterior que ainda está na fatura aberta', async () => {
    vi.mocked(findTransactionsInRange).mockResolvedValue([
      reportTransaction({ date: new Date('2026-07-25T00:00:00Z'), amount: 60_000 }),
    ])

    const element = (await NortePage()) as unknown as {
      props: { insights: Insight[] }
    }

    const ids = element.props.insights.map((insight) => insight.id)
    expect(ids).toContain('card-limite-alto')
    expect(ids).not.toContain('card-limite-folgado')
  })
})
