import type { Currency } from '@/lib/finance/money'
import type { GoalStatus } from '@/lib/finance/goals'

/** Onde um insight pode aparecer. `norte` mostra todos, sem filtro. */
export type Surface = 'dashboard' | 'cartoes' | 'metas' | 'norte'

/**
 * Tom semântico, não cor. A tradução para cor acontece só em
 * components/copilot/InsightItem.tsx — lib/ não conhece cor.
 */
export type Tone = 'atencao' | 'neutro' | 'positivo'

export interface Insight {
  /** Estável: serve de key na renderização e de âncora nos testes. */
  id: string
  surfaces: Surface[]
  tone: Tone
  /** Frase pronta, em português, com os números já formatados. */
  text: string
}

/**
 * Os tipos abaixo são view models do copiloto, não os de lib/finance.
 * As regras precisam de nomes legíveis para compor texto, e BudgetUsage
 * carrega só categoryId — a tradução acontece na página, que já tem as
 * categorias em mãos.
 */
export interface BudgetInsightInput {
  categoryName: string
  /** 0–100, travado em 100 no estouro (vem de BudgetUsage). */
  usagePct: number
  /** Negativo quando estourou. */
  available: number
  exceeded: boolean
}

export interface CardInsightInput {
  cardName: string
  usagePct: number
  available: number
  dueOn: Date
}

export interface GoalInsightInput {
  goalName: string
  pct: number
  remaining: number
  status: GoalStatus
}

export interface CategoryInsightInput {
  categoryName: string
  /** null quando não havia gasto no mês anterior para comparar. */
  deltaPct: number | null
}

export interface MonthTotals {
  totalIn: number
  totalOut: number
}

export interface InsightInput {
  budgets: BudgetInsightInput[]
  cards: CardInsightInput[]
  goals: GoalInsightInput[]
  categories: CategoryInsightInput[]
  /** null quando a página não carrega transações do mês. */
  monthTotals: MonthTotals | null
  currency: Currency
}
