# Norte — insights (Sub-projeto 6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ligar o copiloto: um motor de regras determinísticas em `lib/copilot/` que lê o que o produto já calcula e produz frases prontas, preenchendo os três painéis "Echo" hoje desabilitados e transformando `/norte` numa tela de verdade.

**Architecture:** Onze regras puras, agrupadas por domínio em `lib/copilot/{budgets,cards,goals,spending}.ts`, cada uma devolvendo `Insight[]`. Um motor (`insights.ts`) roda todas, ordena por tom e filtra por superfície. Cada regra declara em quais telas aparece, então a mesma regra serve duas telas sem duplicação. As páginas passam dados já calculados — nenhuma consulta nova ao banco.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript strict, Vitest + Testing Library, Playwright. Nenhuma dependência nova.

## Global Constraints

- **Idioma:** português apenas no que o usuário lê (interface, rótulos, rotas). Funções, tipos, variáveis, parâmetros e nomes de arquivo em inglês. Comentários em português.
- Valores monetários são inteiros em centavos (`Int`), nunca ponto flutuante.
- `Transaction.valor` é sempre positivo; o sinal vem de `tipo`.
- Toda fronteira de data usa **getters UTC** (`getUTCDate`, `getUTCMonth`, `getUTCFullYear`, `Date.UTC`) ou os helpers de `lib/finance/period.ts`. "Hoje" vem de `todayLocal()` e é **passado como parâmetro** — nenhuma função pura lê o relógio.
- `lib/finance/` e `lib/copilot/` não importam React nem Prisma.
- Componentes nunca chamam Prisma direto. Passam por `lib/db/`.
- Checagem de posse por `userId` mora em `lib/db/`, junto da query.
- TypeScript `strict`. Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- Funções puras são **totais**: nunca lançam; entrada vazia devolve estrutura zerada; divisão por zero devolve 0.
- **Nenhuma dependência nova no `package.json`.** `@testing-library/user-event` NÃO está instalado — use `fireEvent` do `@testing-library/react`.
- `lib/copilot/` não conhece cor. O `tone` é semântico; a tradução para cor acontece só em `components/copilot/InsightItem.tsx`.
- Este sub-projeto **não muda o schema** e **não escreve no banco**. Só lê.

Spec completa em `docs/superpowers/specs/2026-08-03-norte-insights-design.md`.

---

## Estrutura de arquivos

```
lib/copilot/
  types.ts                                   Insight, Surface, Tone, tipos de entrada
  budgets.ts             budgets.test.ts     3 regras de limite por categoria
  cards.ts               cards.test.ts       4 regras de cartão e fatura
  goals.ts               goals.test.ts       2 regras de meta
  spending.ts            spending.test.ts    2 regras de gasto e categoria
  insights.ts            insights.test.ts    motor: roda todas, ordena, filtra

lib/finance/
  goals.ts               (modificar) estreita o parâmetro de compareGoalProximity

components/copilot/
  InsightItem.tsx        InsightItem.test.tsx

app/(app)/dashboard/
  EchoPanel.tsx          (modificar) deixa de ser placeholder
  page.tsx               (modificar) calcula insights e passa props
  SummaryCard.test.tsx   (modificar) o teste do placeholder não vale mais

app/(app)/cartoes/
  EchoInsightsPanel.tsx  (modificar) deixa de ser placeholder
  page.tsx               (modificar) calcula insights
  CardsView.tsx          (modificar) repassa a prop
  UpcomingInstallments.test.tsx  (modificar) o teste do placeholder não vale mais

app/(app)/metas/
  EchoRecommendations.tsx (modificar) deixa de ser placeholder
  page.tsx                (modificar) calcula insights
  MetasView.tsx           (modificar) repassa a prop

app/(app)/norte/
  page.tsx               (modificar) deixa de ser <EmConstrucao />
  NorteView.tsx          novo

e2e/
  norte.spec.ts
```

---

## Task 1: Tipos e regras de orçamento

**Files:**
- Create: `lib/copilot/types.ts`, `lib/copilot/budgets.ts`
- Test: `lib/copilot/budgets.test.ts`

**Interfaces:**
- Consumes: `Currency` e `formatMoney` de `lib/finance/money.ts`
- Produces:
  - `Surface`, `Tone`, `Insight`, `BudgetInsightInput`, `CardInsightInput`, `GoalInsightInput`, `CategoryInsightInput`, `MonthTotals`, `InsightInput` (todos em `lib/copilot/types.ts`)
  - `budgetInsights(budgets: BudgetInsightInput[], currency: Currency): Insight[]`

Os tipos de entrada são **view models próprios do copiloto**, não os tipos de `lib/finance/`. Motivo: `BudgetUsage` carrega `categoryId`, mas o texto do insight precisa do **nome** da categoria. Traduzir na página mantém `lib/copilot/` puro e sem consulta.

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/copilot/budgets.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { budgetInsights } from './budgets'
import type { BudgetInsightInput } from './types'

function budget(overrides: Partial<BudgetInsightInput> = {}): BudgetInsightInput {
  return {
    categoryName: overrides.categoryName ?? 'Alimentação',
    usagePct: overrides.usagePct ?? 40,
    available: overrides.available ?? 60_000,
    exceeded: overrides.exceeded ?? false,
  }
}

describe('budgetInsights', () => {
  it('devolve vazio sem limites cadastrados', () => {
    expect(budgetInsights([], 'BRL')).toEqual([])
  })

  it('avisa do estouro com o valor que passou', () => {
    const [insight] = budgetInsights(
      [budget({ categoryName: 'Transporte', exceeded: true, usagePct: 100, available: -15_000 })],
      'BRL',
    )

    expect(insight.id).toBe('budget-estourado')
    expect(insight.tone).toBe('atencao')
    expect(insight.text).toContain('Transporte')
    expect(insight.text).toContain('150,00')
  })

  it('escolhe o pior estouro quando há mais de um', () => {
    const [insight] = budgetInsights(
      [
        budget({ categoryName: 'Lazer', exceeded: true, available: -5_000 }),
        budget({ categoryName: 'Transporte', exceeded: true, available: -40_000 }),
      ],
      'BRL',
    )

    expect(insight.text).toContain('Transporte')
  })

  // Borda de baixo do limiar de 80%.
  it('não alerta em 79%', () => {
    const [insight] = budgetInsights([budget({ usagePct: 79 })], 'BRL')

    expect(insight.id).toBe('budget-sob-controle')
    expect(insight.tone).toBe('positivo')
  })

  // Borda de cima do mesmo limiar.
  it('alerta em 80%', () => {
    const [insight] = budgetInsights([budget({ categoryName: 'Mercado', usagePct: 80 })], 'BRL')

    expect(insight.id).toBe('budget-perto-do-teto')
    expect(insight.tone).toBe('atencao')
    expect(insight.text).toContain('Mercado')
    expect(insight.text).toContain('80%')
  })

  // usagePct é travado em 100 no estouro: sem o !exceeded, um limite
  // estourado dispararia também o alerta de "perto do teto".
  it('não conta um limite estourado como perto do teto', () => {
    const [insight] = budgetInsights(
      [budget({ exceeded: true, usagePct: 100, available: -1_000 })],
      'BRL',
    )

    expect(insight.id).toBe('budget-estourado')
    expect(budgetInsights([budget({ exceeded: true, usagePct: 100, available: -1_000 })], 'BRL')).toHaveLength(1)
  })

  it('aparece no dashboard, em metas e no norte', () => {
    const [insight] = budgetInsights([budget()], 'BRL')

    expect(insight.surfaces).toEqual(['dashboard', 'metas', 'norte'])
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- copilot/budgets`
Expected: FAIL com `Failed to resolve import "./budgets"`

- [ ] **Step 3: Criar os tipos**

Criar `lib/copilot/types.ts`:

```ts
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
```

- [ ] **Step 4: Implementar as regras**

Criar `lib/copilot/budgets.ts`:

```ts
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { BudgetInsightInput, Insight } from './types'

/** Limiar do alerta de proximidade. Número escolhido, não derivado. */
const NEAR_LIMIT_PCT = 80

const SURFACES = ['dashboard', 'metas', 'norte'] as const

/**
 * Cascata de três desfechos mutuamente exclusivos: estourou, está perto, ou
 * está tudo bem. Sempre produz exatamente um insight quando há limites —
 * o terceiro é o fallback positivo que impede painel vazio.
 */
export function budgetInsights(
  budgets: BudgetInsightInput[],
  currency: Currency,
): Insight[] {
  if (budgets.length === 0) return []

  const exceeded = budgets.filter((budget) => budget.exceeded)
  if (exceeded.length > 0) {
    // available é negativo no estouro; o menor é o pior.
    const worst = [...exceeded].sort((a, b) => a.available - b.available)[0]
    return [
      {
        id: 'budget-estourado',
        surfaces: [...SURFACES],
        tone: 'atencao',
        text: `${worst.categoryName} passou do limite em ${formatMoney(-worst.available, currency)}.`,
      },
    ]
  }

  // O !exceeded é redundante depois do early return acima, mas deixa a
  // regra correta se lida isolada: usagePct trava em 100 no estouro.
  const near = budgets.filter(
    (budget) => budget.usagePct >= NEAR_LIMIT_PCT && !budget.exceeded,
  )
  if (near.length > 0) {
    const worst = [...near].sort((a, b) => b.usagePct - a.usagePct)[0]
    return [
      {
        id: 'budget-perto-do-teto',
        surfaces: [...SURFACES],
        tone: 'atencao',
        text: `${worst.categoryName} já usou ${worst.usagePct}% do limite do mês.`,
      },
    ]
  }

  return [
    {
      id: 'budget-sob-controle',
      surfaces: [...SURFACES],
      tone: 'positivo',
      text: `Nenhum limite do mês passou de ${NEAR_LIMIT_PCT}%.`,
    },
  ]
}
```

- [ ] **Step 5: Rodar e confirmar que passa**

Run: `npm test -- copilot/budgets`
Expected: PASS, 7/7

- [ ] **Step 6: Commit**

```bash
git add lib/copilot/types.ts lib/copilot/budgets.ts lib/copilot/budgets.test.ts
git commit -m "feat: adiciona os tipos do copiloto e as regras de orçamento"
```

---

## Task 2: Regras de cartão e fatura

**Files:**
- Create: `lib/copilot/cards.ts`
- Test: `lib/copilot/cards.test.ts`

**Interfaces:**
- Consumes: `Insight`, `CardInsightInput` (Task 1); `daysUntil` de `lib/finance/invoice.ts`; `formatMoney`, `Currency`
- Produces: `cardInsights(cards: CardInsightInput[], today: Date, currency: Currency): Insight[]`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/copilot/cards.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { cardInsights } from './cards'
import type { CardInsightInput } from './types'

const HOJE = new Date('2026-08-03T00:00:00Z')

function card(overrides: Partial<CardInsightInput> = {}): CardInsightInput {
  return {
    cardName: overrides.cardName ?? 'Nubank',
    usagePct: overrides.usagePct ?? 20,
    available: overrides.available ?? 400_000,
    dueOn: overrides.dueOn ?? new Date('2026-08-25T00:00:00Z'),
  }
}

function byId(cards: CardInsightInput[], id: string) {
  return cardInsights(cards, HOJE, 'BRL').find((insight) => insight.id === id)
}

describe('cardInsights', () => {
  it('devolve vazio sem cartões', () => {
    expect(cardInsights([], HOJE, 'BRL')).toEqual([])
  })

  // Borda de baixo do limiar de 50%.
  it('em 49% diz que está folgado', () => {
    expect(byId([card({ usagePct: 49 })], 'card-limite-alto')).toBeUndefined()

    const folgado = byId([card({ cardName: 'Itaú', usagePct: 49 })], 'card-limite-folgado')
    expect(folgado?.tone).toBe('positivo')
    expect(folgado?.text).toContain('Itaú')
    expect(folgado?.text).toContain('49%')
  })

  // Borda de cima do mesmo limiar.
  it('em 50% alerta', () => {
    const alto = byId([card({ cardName: 'Nubank', usagePct: 50 })], 'card-limite-alto')

    expect(alto?.tone).toBe('atencao')
    expect(alto?.text).toContain('Nubank')
    expect(alto?.text).toContain('50%')
    expect(byId([card({ usagePct: 50 })], 'card-limite-folgado')).toBeUndefined()
  })

  it('aponta o cartão com mais limite disponível', () => {
    const folga = byId(
      [
        card({ cardName: 'Nubank', available: 100_000 }),
        card({ cardName: 'Itaú', available: 700_000 }),
      ],
      'card-folga',
    )

    expect(folga?.tone).toBe('neutro')
    expect(folga?.text).toContain('Itaú')
    expect(folga?.text).toContain('7.000,00')
  })

  // Borda de cima da janela de 5 dias.
  it('avisa da fatura que vence em 5 dias', () => {
    const fatura = byId(
      [card({ cardName: 'Nubank', dueOn: new Date('2026-08-08T00:00:00Z') })],
      'card-fatura-proxima',
    )

    expect(fatura?.tone).toBe('atencao')
    expect(fatura?.text).toContain('5 dias')
  })

  // Borda de fora da mesma janela.
  it('não avisa da fatura que vence em 6 dias', () => {
    expect(
      byId([card({ dueOn: new Date('2026-08-09T00:00:00Z') })], 'card-fatura-proxima'),
    ).toBeUndefined()
  })

  it('escreve hoje e amanhã por extenso', () => {
    expect(byId([card({ dueOn: HOJE })], 'card-fatura-proxima')?.text).toContain('vence hoje')
    expect(
      byId([card({ dueOn: new Date('2026-08-04T00:00:00Z') })], 'card-fatura-proxima')?.text,
    ).toContain('vence amanhã')
  })

  it('ignora fatura já vencida', () => {
    expect(
      byId([card({ dueOn: new Date('2026-08-01T00:00:00Z') })], 'card-fatura-proxima'),
    ).toBeUndefined()
  })

  it('aparece em cartões e no norte', () => {
    const [insight] = cardInsights([card()], HOJE, 'BRL')

    expect(insight.surfaces).toEqual(['cartoes', 'norte'])
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- copilot/cards`
Expected: FAIL com `Failed to resolve import "./cards"`

- [ ] **Step 3: Implementar**

Criar `lib/copilot/cards.ts`:

```ts
import { daysUntil } from '@/lib/finance/invoice'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CardInsightInput, Insight } from './types'

/** Limiares escolhidos, não derivados — ficam num lugar só. */
const HIGH_USAGE_PCT = 50
const DUE_SOON_DAYS = 5

const SURFACES = ['cartoes', 'norte'] as const

/** Texto do prazo. "em 0 dias" e "em 1 dias" soam errados em português. */
function prazoLabel(dias: number): string {
  if (dias === 0) return 'vence hoje'
  if (dias === 1) return 'vence amanhã'
  return `vence em ${dias} dias`
}

export function cardInsights(
  cards: CardInsightInput[],
  today: Date,
  currency: Currency,
): Insight[] {
  if (cards.length === 0) return []

  const insights: Insight[] = []

  const busiest = [...cards].sort((a, b) => b.usagePct - a.usagePct)[0]
  insights.push(
    busiest.usagePct >= HIGH_USAGE_PCT
      ? {
          id: 'card-limite-alto',
          surfaces: [...SURFACES],
          tone: 'atencao',
          text: `${busiest.cardName} já usou ${busiest.usagePct}% do limite — vale acompanhar de perto.`,
        }
      : {
          id: 'card-limite-folgado',
          surfaces: [...SURFACES],
          tone: 'positivo',
          text: `Nenhum cartão está perto do limite este mês. ${busiest.cardName} é o mais usado, com ${busiest.usagePct}%.`,
        },
  )

  const roomiest = [...cards].sort((a, b) => b.available - a.available)[0]
  insights.push({
    id: 'card-folga',
    surfaces: [...SURFACES],
    tone: 'neutro',
    text: `${roomiest.cardName} é o cartão com mais limite disponível: ${formatMoney(roomiest.available, currency)}.`,
  })

  const nextDue = [...cards].sort((a, b) => a.dueOn.getTime() - b.dueOn.getTime())[0]
  const dias = daysUntil(nextDue.dueOn, today)
  if (dias >= 0 && dias <= DUE_SOON_DAYS) {
    insights.push({
      id: 'card-fatura-proxima',
      surfaces: [...SURFACES],
      tone: 'atencao',
      text: `A fatura do ${nextDue.cardName} ${prazoLabel(dias)}.`,
    })
  }

  return insights
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- copilot/cards`
Expected: PASS, 9/9

- [ ] **Step 5: Commit**

```bash
git add lib/copilot/cards.ts lib/copilot/cards.test.ts
git commit -m "feat: adiciona as regras de cartão e fatura do copiloto"
```

---

## Task 3: Regras de meta

**Files:**
- Create: `lib/copilot/goals.ts`
- Modify: `lib/finance/goals.ts` (assinatura de `compareGoalProximity`)
- Test: `lib/copilot/goals.test.ts`

**Interfaces:**
- Consumes: `Insight`, `GoalInsightInput` (Task 1); `compareGoalProximity` de `lib/finance/goals.ts`; `formatMoney`, `Currency`
- Produces: `goalInsights(goals: GoalInsightInput[], currency: Currency): Insight[]`

`compareGoalProximity` hoje exige `GoalProgress` inteiro, mas usa só `pct` e `remaining`. Estreitar o parâmetro deixa o copiloto reusar a mesma ordenação em vez de inventar uma quarta grafia de "meta mais próxima" — foi exatamente o defeito que a revisão final do Sub-projeto 5 corrigiu.

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/copilot/goals.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { goalInsights } from './goals'
import type { GoalInsightInput } from './types'

function goal(overrides: Partial<GoalInsightInput> = {}): GoalInsightInput {
  return {
    goalName: overrides.goalName ?? 'Reserva de emergência',
    pct: overrides.pct ?? 50,
    remaining: overrides.remaining ?? 300_000,
    status: overrides.status ?? 'noRitmo',
  }
}

function byId(goals: GoalInsightInput[], id: string) {
  return goalInsights(goals, 'BRL').find((insight) => insight.id === id)
}

describe('goalInsights', () => {
  it('devolve vazio sem metas', () => {
    expect(goalInsights([], 'BRL')).toEqual([])
  })

  it('avisa da meta atrasada com progresso e faltante', () => {
    const atrasada = byId(
      [goal({ goalName: 'Viagem', status: 'atrasada', pct: 20, remaining: 800_000 })],
      'goal-atrasada',
    )

    expect(atrasada?.tone).toBe('atencao')
    expect(atrasada?.text).toContain('Viagem')
    expect(atrasada?.text).toContain('20%')
    expect(atrasada?.text).toContain('8.000,00')
  })

  // semRitmo é ausência de aportes para calcular ritmo, não atraso —
  // tratá-lo como alerta acusaria toda meta recém-criada.
  it('não trata semRitmo como atraso', () => {
    expect(byId([goal({ status: 'semRitmo' })], 'goal-atrasada')).toBeUndefined()
  })

  it('escolhe a meta mais atrasada quando há mais de uma', () => {
    const atrasada = byId(
      [
        goal({ goalName: 'Carro', status: 'atrasada', pct: 60 }),
        goal({ goalName: 'Viagem', status: 'atrasada', pct: 10 }),
      ],
      'goal-atrasada',
    )

    expect(atrasada?.text).toContain('Viagem')
  })

  it('aponta a meta ativa mais próxima de concluir', () => {
    const proxima = byId(
      [
        goal({ goalName: 'Viagem', pct: 30, remaining: 700_000 }),
        goal({ goalName: 'Notebook', pct: 90, remaining: 50_000 }),
      ],
      'goal-proxima',
    )

    expect(proxima?.tone).toBe('positivo')
    expect(proxima?.text).toContain('Notebook')
    expect(proxima?.text).toContain('90%')
  })

  it('desempata pelo menor faltante, como compareGoalProximity', () => {
    const proxima = byId(
      [
        goal({ goalName: 'Viagem', pct: 80, remaining: 400_000 }),
        goal({ goalName: 'Notebook', pct: 80, remaining: 100_000 }),
      ],
      'goal-proxima',
    )

    expect(proxima?.text).toContain('Notebook')
  })

  it('ignora metas concluídas na próxima conquista', () => {
    const proxima = byId(
      [
        goal({ goalName: 'Antiga', pct: 100, remaining: 0, status: 'concluida' }),
        goal({ goalName: 'Viagem', pct: 30, remaining: 700_000 }),
      ],
      'goal-proxima',
    )

    expect(proxima?.text).toContain('Viagem')
  })

  it('não devolve próxima conquista quando todas estão concluídas', () => {
    expect(
      byId([goal({ pct: 100, remaining: 0, status: 'concluida' })], 'goal-proxima'),
    ).toBeUndefined()
  })

  it('aparece em metas e no norte', () => {
    const [insight] = goalInsights([goal()], 'BRL')

    expect(insight.surfaces).toEqual(['metas', 'norte'])
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- copilot/goals`
Expected: FAIL com `Failed to resolve import "./goals"`

- [ ] **Step 3: Estreitar `compareGoalProximity`**

Em `lib/finance/goals.ts`, trocar a assinatura. Só o tipo do parâmetro muda; o corpo fica igual:

```ts
/**
 * Ordena por proximidade de conclusão: maior progresso primeiro, empate
 * desfeito pelo menor faltante. O parâmetro é estreito de propósito, para
 * que lib/copilot reuse esta ordenação sem montar um GoalProgress inteiro —
 * uma grafia só de "meta mais próxima".
 */
export function compareGoalProximity(
  a: Pick<GoalProgress, 'pct' | 'remaining'>,
  b: Pick<GoalProgress, 'pct' | 'remaining'>,
): number {
  if (a.pct !== b.pct) return b.pct - a.pct
  return a.remaining - b.remaining
}
```

- [ ] **Step 4: Implementar as regras**

Criar `lib/copilot/goals.ts`:

```ts
import { compareGoalProximity } from '@/lib/finance/goals'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { GoalInsightInput, Insight } from './types'

const SURFACES = ['metas', 'norte'] as const

export function goalInsights(
  goals: GoalInsightInput[],
  currency: Currency,
): Insight[] {
  if (goals.length === 0) return []

  const insights: Insight[] = []

  // Só 'atrasada' alerta. 'semRitmo' significa que ainda não há aportes
  // suficientes para calcular ritmo — meta nova, não meta em apuros.
  const atrasadas = goals.filter((goal) => goal.status === 'atrasada')
  if (atrasadas.length > 0) {
    const pior = [...atrasadas].sort((a, b) => a.pct - b.pct)[0]
    insights.push({
      id: 'goal-atrasada',
      surfaces: [...SURFACES],
      tone: 'atencao',
      text: `${pior.goalName} está atrasada: ${pior.pct}% concluída, faltam ${formatMoney(pior.remaining, currency)}.`,
    })
  }

  const ativas = goals.filter((goal) => goal.status !== 'concluida')
  if (ativas.length > 0) {
    const proxima = [...ativas].sort(compareGoalProximity)[0]
    insights.push({
      id: 'goal-proxima',
      surfaces: [...SURFACES],
      tone: 'positivo',
      text: `${proxima.goalName} é sua meta mais próxima: ${proxima.pct}% concluída, faltam ${formatMoney(proxima.remaining, currency)}.`,
    })
  }

  return insights
}
```

- [ ] **Step 5: Rodar e confirmar que passa**

Run: `npm test -- copilot/goals lib/finance/goals`
Expected: PASS. Os testes existentes de `lib/finance/goals` continuam verdes — a assinatura ficou mais permissiva, não mais restrita.

- [ ] **Step 6: Commit**

```bash
git add lib/copilot/goals.ts lib/copilot/goals.test.ts lib/finance/goals.ts
git commit -m "feat: adiciona as regras de meta do copiloto"
```

---

## Task 4: Regras de gasto e categoria

**Files:**
- Create: `lib/copilot/spending.ts`
- Test: `lib/copilot/spending.test.ts`

**Interfaces:**
- Consumes: `Insight`, `CategoryInsightInput`, `MonthTotals` (Task 1); `formatMoney`, `Currency`
- Produces: `spendingInsights(categories: CategoryInsightInput[], monthTotals: MonthTotals | null, currency: Currency): Insight[]`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/copilot/spending.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { spendingInsights } from './spending'
import type { CategoryInsightInput, MonthTotals } from './types'

function categoria(overrides: Partial<CategoryInsightInput> = {}): CategoryInsightInput {
  return {
    categoryName: overrides.categoryName ?? 'Alimentação',
    deltaPct: overrides.deltaPct !== undefined ? overrides.deltaPct : 5,
  }
}

function totais(overrides: Partial<MonthTotals> = {}): MonthTotals {
  return {
    totalIn: overrides.totalIn ?? 1_000_000,
    totalOut: overrides.totalOut ?? 600_000,
  }
}

function byId(
  categories: CategoryInsightInput[],
  monthTotals: MonthTotals | null,
  id: string,
) {
  return spendingInsights(categories, monthTotals, 'BRL').find((i) => i.id === id)
}

describe('spendingInsights', () => {
  it('devolve vazio sem categorias e sem totais', () => {
    expect(spendingInsights([], null, 'BRL')).toEqual([])
  })

  it('aponta a categoria que mais subiu', () => {
    const subiu = byId(
      [
        categoria({ categoryName: 'Lazer', deltaPct: 15 }),
        categoria({ categoryName: 'Transporte', deltaPct: 62 }),
      ],
      null,
      'categoria-subiu',
    )

    expect(subiu?.tone).toBe('atencao')
    expect(subiu?.text).toContain('Transporte')
    expect(subiu?.text).toContain('62%')
  })

  // Borda: só alta relevante vira insight. Sem isso, qualquer oscilação
  // de 1% viraria alerta todo mês.
  it('ignora alta menor que 20%', () => {
    expect(byId([categoria({ deltaPct: 19 })], null, 'categoria-subiu')).toBeUndefined()
  })

  it('alerta a partir de 20%', () => {
    expect(byId([categoria({ deltaPct: 20 })], null, 'categoria-subiu')).toBeDefined()
  })

  it('ignora queda e categoria sem comparação', () => {
    expect(byId([categoria({ deltaPct: -30 })], null, 'categoria-subiu')).toBeUndefined()
    expect(byId([categoria({ deltaPct: null })], null, 'categoria-subiu')).toBeUndefined()
  })

  it('comemora quando entrou mais do que saiu', () => {
    const saldo = byId([], totais({ totalIn: 1_000_000, totalOut: 600_000 }), 'saldo-do-mes')

    expect(saldo?.tone).toBe('positivo')
    expect(saldo?.text).toContain('4.000,00')
  })

  it('alerta quando saiu mais do que entrou', () => {
    const saldo = byId([], totais({ totalIn: 500_000, totalOut: 800_000 }), 'saldo-do-mes')

    expect(saldo?.tone).toBe('atencao')
    expect(saldo?.text).toContain('3.000,00')
  })

  // Empate é vermelho: não sobrou nada.
  it('trata empate como atenção', () => {
    const saldo = byId([], totais({ totalIn: 500_000, totalOut: 500_000 }), 'saldo-do-mes')

    expect(saldo?.tone).toBe('atencao')
  })

  it('aparece no dashboard e no norte', () => {
    const [insight] = spendingInsights([], totais(), 'BRL')

    expect(insight.surfaces).toEqual(['dashboard', 'norte'])
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- copilot/spending`
Expected: FAIL com `Failed to resolve import "./spending"`

- [ ] **Step 3: Implementar**

Criar `lib/copilot/spending.ts`:

```ts
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CategoryInsightInput, Insight, MonthTotals } from './types'

/**
 * Alta mínima para virar alerta. Sem um piso, qualquer oscilação de 1%
 * viraria insight todo mês e o painel viraria ruído.
 */
const RELEVANT_RISE_PCT = 20

const SURFACES = ['dashboard', 'norte'] as const

export function spendingInsights(
  categories: CategoryInsightInput[],
  monthTotals: MonthTotals | null,
  currency: Currency,
): Insight[] {
  const insights: Insight[] = []

  const subiram = categories.filter(
    (categoria) => categoria.deltaPct !== null && categoria.deltaPct >= RELEVANT_RISE_PCT,
  )
  if (subiram.length > 0) {
    const maior = [...subiram].sort((a, b) => (b.deltaPct ?? 0) - (a.deltaPct ?? 0))[0]
    insights.push({
      id: 'categoria-subiu',
      surfaces: [...SURFACES],
      tone: 'atencao',
      text: `${maior.categoryName} subiu ${maior.deltaPct}% em relação ao mês passado.`,
    })
  }

  if (monthTotals !== null) {
    const saldo = monthTotals.totalIn - monthTotals.totalOut
    insights.push(
      saldo > 0
        ? {
            id: 'saldo-do-mes',
            surfaces: [...SURFACES],
            tone: 'positivo',
            text: `Este mês sobrou ${formatMoney(saldo, currency)}.`,
          }
        : {
            id: 'saldo-do-mes',
            surfaces: [...SURFACES],
            tone: 'atencao',
            text: `Este mês saiu ${formatMoney(-saldo, currency)} a mais do que entrou.`,
          },
    )
  }

  return insights
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- copilot/spending`
Expected: PASS, 9/9

- [ ] **Step 5: Commit**

```bash
git add lib/copilot/spending.ts lib/copilot/spending.test.ts
git commit -m "feat: adiciona as regras de gasto e categoria do copiloto"
```

---

## Task 5: O motor

**Files:**
- Create: `lib/copilot/insights.ts`
- Test: `lib/copilot/insights.test.ts`

**Interfaces:**
- Consumes: `budgetInsights` (Task 1), `cardInsights` (Task 2), `goalInsights` (Task 3), `spendingInsights` (Task 4); `InsightInput`, `Insight`, `Surface`
- Produces:
  - `computeInsights(input: InsightInput, today: Date): Insight[]`
  - `insightsForSurface(insights: Insight[], surface: Surface): Insight[]`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/copilot/insights.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { computeInsights, insightsForSurface } from './insights'
import type { InsightInput } from './types'

const HOJE = new Date('2026-08-03T00:00:00Z')

function input(overrides: Partial<InsightInput> = {}): InsightInput {
  return {
    budgets: overrides.budgets ?? [],
    cards: overrides.cards ?? [],
    goals: overrides.goals ?? [],
    categories: overrides.categories ?? [],
    monthTotals: overrides.monthTotals !== undefined ? overrides.monthTotals : null,
    currency: overrides.currency ?? 'BRL',
  }
}

describe('computeInsights', () => {
  // Conta nova: nenhuma regra tem dados. É a única situação em que o Echo
  // cala — a tela mostra o estado vazio.
  it('devolve vazio sem dado nenhum', () => {
    expect(computeInsights(input(), HOJE)).toEqual([])
  })

  it('ordena atenção antes de neutro antes de positivo', () => {
    const insights = computeInsights(
      input({
        cards: [
          { cardName: 'Nubank', usagePct: 70, available: 100_000, dueOn: new Date('2026-09-10T00:00:00Z') },
        ],
        budgets: [{ categoryName: 'Mercado', usagePct: 10, available: 90_000, exceeded: false }],
      }),
      HOJE,
    )

    const tons = insights.map((insight) => insight.tone)
    expect(tons).toEqual([...tons].sort((a, b) => {
      const ordem = { atencao: 0, neutro: 1, positivo: 2 }
      return ordem[a] - ordem[b]
    }))
    expect(tons[0]).toBe('atencao')
  })

  it('junta insights de todos os domínios', () => {
    const ids = computeInsights(
      input({
        budgets: [{ categoryName: 'Mercado', usagePct: 10, available: 90_000, exceeded: false }],
        cards: [{ cardName: 'Nubank', usagePct: 10, available: 500_000, dueOn: new Date('2026-09-10T00:00:00Z') }],
        goals: [{ goalName: 'Viagem', pct: 40, remaining: 600_000, status: 'noRitmo' }],
        monthTotals: { totalIn: 1_000_000, totalOut: 400_000 },
      }),
      HOJE,
    ).map((insight) => insight.id)

    expect(ids).toContain('budget-sob-controle')
    expect(ids).toContain('card-limite-folgado')
    expect(ids).toContain('goal-proxima')
    expect(ids).toContain('saldo-do-mes')
  })

  it('não devolve ids repetidos', () => {
    const ids = computeInsights(
      input({
        budgets: [
          { categoryName: 'Mercado', usagePct: 10, available: 90_000, exceeded: false },
          { categoryName: 'Lazer', usagePct: 20, available: 80_000, exceeded: false },
        ],
      }),
      HOJE,
    ).map((insight) => insight.id)

    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('insightsForSurface', () => {
  const todos = computeInsights(
    input({
      budgets: [{ categoryName: 'Mercado', usagePct: 10, available: 90_000, exceeded: false }],
      cards: [{ cardName: 'Nubank', usagePct: 10, available: 500_000, dueOn: new Date('2026-09-10T00:00:00Z') }],
      goals: [{ goalName: 'Viagem', pct: 40, remaining: 600_000, status: 'noRitmo' }],
    }),
    HOJE,
  )

  it('filtra por superfície', () => {
    const cartoes = insightsForSurface(todos, 'cartoes')

    expect(cartoes.length).toBeGreaterThan(0)
    expect(cartoes.every((insight) => insight.surfaces.includes('cartoes'))).toBe(true)
    expect(cartoes.some((insight) => insight.id.startsWith('goal-'))).toBe(false)
  })

  it('norte recebe tudo', () => {
    expect(insightsForSurface(todos, 'norte')).toHaveLength(todos.length)
  })

  it('preserva a ordem por tom', () => {
    const metas = insightsForSurface(todos, 'metas')

    expect(metas).toEqual(todos.filter((insight) => insight.surfaces.includes('metas')))
  })

  it('devolve vazio quando nada serve a superfície', () => {
    expect(insightsForSurface([], 'dashboard')).toEqual([])
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- copilot/insights`
Expected: FAIL com `Failed to resolve import "./insights"`

- [ ] **Step 3: Implementar**

Criar `lib/copilot/insights.ts`:

```ts
import { budgetInsights } from './budgets'
import { cardInsights } from './cards'
import { goalInsights } from './goals'
import { spendingInsights } from './spending'
import type { Insight, InsightInput, Surface, Tone } from './types'

/** Atenção primeiro; positivo por último. O Dashboard mostra só o primeiro. */
const TONE_ORDER: Record<Tone, number> = {
  atencao: 0,
  neutro: 1,
  positivo: 2,
}

/**
 * Roda todas as famílias de regra e ordena. A ordem de declaração das
 * regras desempata, então o resultado é determinístico — nada de sort
 * instável decidindo o que aparece no Dashboard.
 */
export function computeInsights(input: InsightInput, today: Date): Insight[] {
  const todos = [
    ...budgetInsights(input.budgets, input.currency),
    ...cardInsights(input.cards, today, input.currency),
    ...goalInsights(input.goals, input.currency),
    ...spendingInsights(input.categories, input.monthTotals, input.currency),
  ]

  return todos
    .map((insight, ordem) => ({ insight, ordem }))
    .sort(
      (a, b) =>
        TONE_ORDER[a.insight.tone] - TONE_ORDER[b.insight.tone] || a.ordem - b.ordem,
    )
    .map(({ insight }) => insight)
}

export function insightsForSurface(insights: Insight[], surface: Surface): Insight[] {
  return insights.filter((insight) => insight.surfaces.includes(surface))
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- copilot`
Expected: PASS, toda a suíte de `lib/copilot`

- [ ] **Step 5: Commit**

```bash
git add lib/copilot/insights.ts lib/copilot/insights.test.ts
git commit -m "feat: adiciona o motor de insights do copiloto"
```

---

## Task 6: O componente da linha de insight

**Files:**
- Create: `components/copilot/InsightItem.tsx`
- Test: `components/copilot/InsightItem.test.tsx`

**Interfaces:**
- Consumes: `Insight`, `Tone` (Task 1)
- Produces: `<InsightItem insight={Insight} />`

É o único lugar do sistema que traduz `tone` em cor. As classes seguem os tokens já usados em `app/(app)/metas/GoalItem.tsx`.

- [ ] **Step 1: Escrever os testes que falham**

Criar `components/copilot/InsightItem.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { InsightItem } from './InsightItem'
import type { Insight } from '@/lib/copilot/types'

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'budget-sob-controle',
    surfaces: overrides.surfaces ?? ['norte'],
    tone: overrides.tone ?? 'positivo',
    text: overrides.text ?? 'Nenhum limite do mês passou de 80%.',
  }
}

describe('InsightItem', () => {
  it('mostra o texto do insight', () => {
    render(<InsightItem insight={insight({ text: 'Transporte passou do limite em R$ 150,00.' })} />)

    expect(screen.getByText('Transporte passou do limite em R$ 150,00.')).toBeInTheDocument()
  })

  it('dá cores diferentes a tons diferentes', () => {
    const { container: atencao } = render(<InsightItem insight={insight({ tone: 'atencao' })} />)
    const { container: positivo } = render(<InsightItem insight={insight({ tone: 'positivo' })} />)
    const { container: neutro } = render(<InsightItem insight={insight({ tone: 'neutro' })} />)

    const marcador = (root: HTMLElement) =>
      root.querySelector('[data-testid="insight-tone"]')?.className

    expect(marcador(atencao)).not.toBe(marcador(positivo))
    expect(marcador(atencao)).not.toBe(marcador(neutro))
    expect(marcador(neutro)).not.toBe(marcador(positivo))
  })

  it('expõe o tom para leitores de tela', () => {
    render(<InsightItem insight={insight({ tone: 'atencao', text: 'Cuidado.' })} />)

    expect(screen.getByRole('listitem')).toHaveAttribute('data-tone', 'atencao')
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- InsightItem`
Expected: FAIL com `Failed to resolve import "./InsightItem"`

- [ ] **Step 3: Implementar**

Criar `components/copilot/InsightItem.tsx`:

```tsx
import type { Insight, Tone } from '@/lib/copilot/types'

/**
 * Único lugar do sistema que traduz tom em cor — lib/copilot/ é semântico e
 * não conhece cor, do mesmo jeito que lib/finance/ nunca conheceu.
 */
const TONE_DOT: Record<Tone, string> = {
  atencao: 'bg-danger',
  neutro: 'bg-ink-faint',
  positivo: 'bg-success',
}

export function InsightItem({ insight }: { insight: Insight }) {
  return (
    <li data-tone={insight.tone} className="flex items-start gap-2.5">
      <span
        data-testid="insight-tone"
        aria-hidden="true"
        className={`mt-1.5 size-1.5 shrink-0 rounded-full ${TONE_DOT[insight.tone]}`}
      />
      <span className="text-[13px] leading-relaxed text-ink-soft">{insight.text}</span>
    </li>
  )
}
```

`--color-success` e `--color-danger` estão definidos em `app/globals.css` (linhas 23-24, com as variantes de tema escuro nas 62-63), e `app/(app)/metas/GoalItem.tsx` já usa `text-success`/`text-danger` no mesmo espírito.

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- InsightItem`
Expected: PASS, 3/3

- [ ] **Step 5: Commit**

```bash
git add components/copilot/InsightItem.tsx components/copilot/InsightItem.test.tsx
git commit -m "feat: adiciona o componente de linha de insight"
```

---

## Task 7: Painel do Dashboard

**Files:**
- Modify: `app/(app)/dashboard/EchoPanel.tsx`, `app/(app)/dashboard/page.tsx`, `app/(app)/dashboard/SummaryCard.test.tsx`
- Test: `app/(app)/dashboard/EchoPanel.test.tsx`

**Interfaces:**
- Consumes: `Insight` (Task 1), `computeInsights`/`insightsForSurface` (Task 5), `InsightItem` (Task 6)
- Produces: `<EchoPanel insights={Insight[]} />`

O `SummaryCard.test.tsx` tem hoje um `describe('EchoPanel')` que afirma o placeholder (`aria-disabled`, selo "em breve"). Esse comportamento deixa de existir: remova aquele bloco e ponha a cobertura no novo `EchoPanel.test.tsx`.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/(app)/dashboard/EchoPanel.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EchoPanel } from './EchoPanel'
import type { Insight } from '@/lib/copilot/types'

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'saldo-do-mes',
    surfaces: overrides.surfaces ?? ['dashboard', 'norte'],
    tone: overrides.tone ?? 'positivo',
    text: overrides.text ?? 'Este mês sobrou R$ 4.000,00.',
  }
}

describe('EchoPanel', () => {
  it('mostra o insight', () => {
    render(<EchoPanel insights={[insight({ text: 'Este mês sobrou R$ 4.000,00.' })]} />)

    expect(screen.getByText('Este mês sobrou R$ 4.000,00.')).toBeInTheDocument()
  })

  // O design faz insights.slice(0, 1): o Dashboard mostra um só.
  it('mostra apenas o primeiro insight', () => {
    render(
      <EchoPanel
        insights={[
          insight({ id: 'a', text: 'Primeiro.' }),
          insight({ id: 'b', text: 'Segundo.' }),
        ]}
      />,
    )

    expect(screen.getByText('Primeiro.')).toBeInTheDocument()
    expect(screen.queryByText('Segundo.')).not.toBeInTheDocument()
  })

  it('mostra estado vazio sem insights', () => {
    render(<EchoPanel insights={[]} />)

    expect(screen.getByText(/ainda não tem dados suficientes/i)).toBeInTheDocument()
  })

  it('não é mais um placeholder desabilitado', () => {
    render(<EchoPanel insights={[insight()]} />)

    expect(screen.queryByText('em breve')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- dashboard/EchoPanel`
Expected: FAIL — `EchoPanel` não aceita props e ainda renderiza o placeholder

- [ ] **Step 3: Substituir o componente**

Substituir `app/(app)/dashboard/EchoPanel.tsx` inteiro:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'
import { InsightItem } from '@/components/copilot/InsightItem'
import type { Insight } from '@/lib/copilot/types'

export function EchoPanel({ insights }: { insights: Insight[] }) {
  // O design mostra um insight só no Dashboard — insights.slice(0, 1).
  const destaque = insights[0]

  return (
    <Card>
      <CardTitle>Echo</CardTitle>

      {destaque === undefined ? (
        <div className="mt-3 text-[13px] text-ink-soft">
          O Echo ainda não tem dados suficientes para comentar seus gastos.
        </div>
      ) : (
        <ul className="mt-3 flex flex-col gap-2.5">
          <InsightItem insight={destaque} />
        </ul>
      )}
    </Card>
  )
}
```

- [ ] **Step 4: Remover o teste do placeholder**

Em `app/(app)/dashboard/SummaryCard.test.tsx`, apagar o bloco `describe('EchoPanel', ...)` inteiro e o `import { EchoPanel } from './EchoPanel'`. O comportamento que ele afirmava — `aria-disabled`, selo "em breve" — não existe mais.

- [ ] **Step 5: Ligar na página**

Em `app/(app)/dashboard/page.tsx`, depois do `requireProfile`, montar a entrada e calcular. As variáveis `budgetUsages`, `categories`, `currentMonthTx` e `previousMonthTx` já existem na página:

```tsx
const categoryNames = new Map(categories.map((category) => [category.id, category.nome]))

// computeTotals recebe { valor, tipo } em português; findTransactionsInRange
// devolve { amount, kind }. Daí o map.
const totaisDoMes = computeTotals(
  currentMonthTx.map((t) => ({ valor: t.amount, tipo: t.kind })),
)

const insights = computeInsights(
  {
    budgets: budgetUsages.map((usage) => ({
      categoryName: categoryNames.get(usage.categoryId) ?? 'Sem categoria',
      usagePct: usage.usagePct,
      available: usage.available,
      exceeded: usage.exceeded,
    })),
    cards: [],
    goals: [],
    categories: compareCategories(currentMonthTx, previousMonthTx).map((comparison) => ({
      categoryName: categoryNames.get(comparison.categoryId) ?? 'Sem categoria',
      deltaPct: comparison.deltaPct,
    })),
    monthTotals: { totalIn: totaisDoMes.totalIn, totalOut: totaisDoMes.totalOut },
    currency: profile.moedaBase,
  },
  today,
)
```

Adicionar os imports de `computeInsights`/`insightsForSurface` (`@/lib/copilot/insights`), `compareCategories` (`@/lib/finance/categoryStats`) e `computeTotals` (`@/lib/finance/transactions`) caso ainda não existam no arquivo, e trocar `<EchoPanel />` por:

```tsx
<EchoPanel insights={insightsForSurface(insights, 'dashboard')} />
```

- [ ] **Step 6: Rodar tudo**

Run: `npm test && npx tsc --noEmit && npm run lint`
Expected: PASS, 0 errors / 0 warnings

- [ ] **Step 7: Commit**

```bash
git add app/(app)/dashboard components/copilot
git commit -m "feat: preenche o painel Echo do Dashboard com insights"
```

---

## Task 8: Painel de Cartões

**Files:**
- Modify: `app/(app)/cartoes/EchoInsightsPanel.tsx`, `app/(app)/cartoes/page.tsx`, `app/(app)/cartoes/CardsView.tsx`, `app/(app)/cartoes/UpcomingInstallments.test.tsx`
- Test: `app/(app)/cartoes/EchoInsightsPanel.test.tsx`

**Interfaces:**
- Consumes: `Insight`, `computeInsights`/`insightsForSurface`, `InsightItem`
- Produces: `<EchoInsightsPanel insights={Insight[]} />`

O `UpcomingInstallments.test.tsx` tem um `describe('EchoInsightsPanel')` afirmando o placeholder. Mesmo tratamento da Task 7: apagar de lá, cobrir no arquivo novo.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/(app)/cartoes/EchoInsightsPanel.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EchoInsightsPanel } from './EchoInsightsPanel'
import type { Insight } from '@/lib/copilot/types'

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'card-folga',
    surfaces: overrides.surfaces ?? ['cartoes', 'norte'],
    tone: overrides.tone ?? 'neutro',
    text: overrides.text ?? 'Itaú é o cartão com mais limite disponível: R$ 7.000,00.',
  }
}

describe('EchoInsightsPanel', () => {
  // Diferente do Dashboard: aqui a lista inteira aparece.
  it('mostra todos os insights', () => {
    render(
      <EchoInsightsPanel
        insights={[
          insight({ id: 'a', text: 'Primeiro.' }),
          insight({ id: 'b', text: 'Segundo.' }),
        ]}
      />,
    )

    expect(screen.getByText('Primeiro.')).toBeInTheDocument()
    expect(screen.getByText('Segundo.')).toBeInTheDocument()
  })

  it('mostra estado vazio sem insights', () => {
    render(<EchoInsightsPanel insights={[]} />)

    expect(screen.getByText(/ainda não tem dados suficientes/i)).toBeInTheDocument()
  })

  it('não é mais um placeholder desabilitado', () => {
    render(<EchoInsightsPanel insights={[insight()]} />)

    expect(screen.queryByText('em breve')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- cartoes/EchoInsightsPanel`
Expected: FAIL — o componente não aceita props

- [ ] **Step 3: Substituir o componente**

Substituir `app/(app)/cartoes/EchoInsightsPanel.tsx` inteiro:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'
import { InsightItem } from '@/components/copilot/InsightItem'
import type { Insight } from '@/lib/copilot/types'

export function EchoInsightsPanel({ insights }: { insights: Insight[] }) {
  return (
    <Card>
      <CardTitle>Echo — insights sobre seus cartões</CardTitle>

      {insights.length === 0 ? (
        <div className="mt-3 text-[13px] text-ink-soft">
          O Echo ainda não tem dados suficientes para comentar seus cartões.
        </div>
      ) : (
        <ul className="mt-3 flex flex-col gap-2.5">
          {insights.map((insight) => (
            <InsightItem key={insight.id} insight={insight} />
          ))}
        </ul>
      )}
    </Card>
  )
}
```

- [ ] **Step 4: Remover o teste do placeholder**

Em `app/(app)/cartoes/UpcomingInstallments.test.tsx`, apagar o `describe('EchoInsightsPanel', ...)` e seu import.

- [ ] **Step 5: Ligar na página e na view**

Em `app/(app)/cartoes/page.tsx`, depois do `requireProfile`, com `cards`, `summaries` e `cycles` já disponíveis:

```tsx
const insights = computeInsights(
  {
    budgets: [],
    cards: cards.map((card) => ({
      cardName: card.name,
      usagePct: summaries[card.id].usagePct,
      available: summaries[card.id].available,
      dueOn: summaries[card.id].cycle.dueOn,
    })),
    goals: [],
    categories: [],
    monthTotals: null,
    currency: profile.moedaBase,
  },
  today,
)
```

Passar `insights={insightsForSurface(insights, 'cartoes')}` para `<CardsView>`, que declara a prop `insights: Insight[]` e a repassa ao `<EchoInsightsPanel insights={insights} />` na linha onde hoje há `<EchoInsightsPanel />`.

- [ ] **Step 6: Rodar tudo**

Run: `npm test && npx tsc --noEmit && npm run lint`
Expected: PASS, 0 errors / 0 warnings

- [ ] **Step 7: Commit**

```bash
git add app/(app)/cartoes
git commit -m "feat: preenche o painel Echo de Cartões com insights"
```

---

## Task 9: Painel de Metas

**Files:**
- Modify: `app/(app)/metas/EchoRecommendations.tsx`, `app/(app)/metas/page.tsx`, `app/(app)/metas/MetasView.tsx`
- Test: `app/(app)/metas/EchoRecommendations.test.tsx`

**Interfaces:**
- Consumes: `Insight`, `computeInsights`/`insightsForSurface`, `InsightItem`
- Produces: `<EchoRecommendations insights={Insight[]} />`

Este painel não tem teste de placeholder em outro arquivo — nada a remover.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/(app)/metas/EchoRecommendations.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EchoRecommendations } from './EchoRecommendations'
import type { Insight } from '@/lib/copilot/types'

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'goal-proxima',
    surfaces: overrides.surfaces ?? ['metas', 'norte'],
    tone: overrides.tone ?? 'positivo',
    text: overrides.text ?? 'Notebook é sua meta mais próxima: 90% concluída, faltam R$ 500,00.',
  }
}

describe('EchoRecommendations', () => {
  it('mostra todos os insights', () => {
    render(
      <EchoRecommendations
        insights={[
          insight({ id: 'a', text: 'Primeiro.' }),
          insight({ id: 'b', text: 'Segundo.' }),
        ]}
      />,
    )

    expect(screen.getByText('Primeiro.')).toBeInTheDocument()
    expect(screen.getByText('Segundo.')).toBeInTheDocument()
  })

  it('mostra estado vazio sem insights', () => {
    render(<EchoRecommendations insights={[]} />)

    expect(screen.getByText(/ainda não tem dados suficientes/i)).toBeInTheDocument()
  })

  it('não é mais um placeholder desabilitado', () => {
    render(<EchoRecommendations insights={[insight()]} />)

    expect(screen.queryByText('em breve')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- metas/EchoRecommendations`
Expected: FAIL — o componente não aceita props

- [ ] **Step 3: Substituir o componente**

Substituir `app/(app)/metas/EchoRecommendations.tsx` inteiro:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'
import { InsightItem } from '@/components/copilot/InsightItem'
import type { Insight } from '@/lib/copilot/types'

export function EchoRecommendations({ insights }: { insights: Insight[] }) {
  return (
    <Card>
      <CardTitle>Recomendações</CardTitle>

      {insights.length === 0 ? (
        <div className="mt-3 text-[13px] text-ink-soft">
          O Echo ainda não tem dados suficientes para sugerir ajustes.
        </div>
      ) : (
        <ul className="mt-3 flex flex-col gap-2.5">
          {insights.map((insight) => (
            <InsightItem key={insight.id} insight={insight} />
          ))}
        </ul>
      )}
    </Card>
  )
}
```

- [ ] **Step 4: Ligar na página e na view**

Em `app/(app)/metas/page.tsx`, depois do `requireProfile`, com `usages` (de `computeBudgetUsage`), `categories`, `goals` e `progresses` já disponíveis:

```tsx
const categoryNames = new Map(categories.map((category) => [category.id, category.nome]))
const goalNames = new Map(goals.map((goal) => [goal.id, goal.name]))

const insights = computeInsights(
  {
    budgets: usages.map((usage) => ({
      categoryName: categoryNames.get(usage.categoryId) ?? 'Sem categoria',
      usagePct: usage.usagePct,
      available: usage.available,
      exceeded: usage.exceeded,
    })),
    cards: [],
    goals: progresses.map((progress) => ({
      goalName: goalNames.get(progress.goalId) ?? 'Meta',
      pct: progress.pct,
      remaining: progress.remaining,
      status: progress.status,
    })),
    categories: [],
    monthTotals: null,
    currency: profile.moedaBase,
  },
  today,
)
```

Os nomes acima são os que o arquivo já usa: `usages` (linha 55), `progresses` (linha 49), `goals` e `categories` do `Promise.all`.

Passar `insights={insightsForSurface(insights, 'metas')}` para `<MetasView>`, que declara a prop `insights: Insight[]` e a repassa ao `<EchoRecommendations insights={insights} />` na linha onde hoje há `<EchoRecommendations />`.

- [ ] **Step 5: Rodar tudo**

Run: `npm test && npx tsc --noEmit && npm run lint`
Expected: PASS, 0 errors / 0 warnings

- [ ] **Step 6: Commit**

```bash
git add app/(app)/metas
git commit -m "feat: preenche o painel de Recomendações de Metas com insights"
```

---

## Task 10: A tela /norte

**Files:**
- Modify: `app/(app)/norte/page.tsx`
- Create: `app/(app)/norte/NorteView.tsx`
- Test: `app/(app)/norte/NorteView.test.tsx`

**Interfaces:**
- Consumes: tudo das Tasks 1–6; `listGoals`, `listContributions` (`lib/db/goals`), `currentBudgetLimits` (`lib/db/budgets`), `listCategories`, `listCreditCards`, `findTransactionsInRange`, `requireProfile`
- Produces: rota `/norte` funcional

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/(app)/norte/NorteView.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NorteView } from './NorteView'
import type { Insight } from '@/lib/copilot/types'

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'budget-estourado',
    surfaces: overrides.surfaces ?? ['dashboard', 'metas', 'norte'],
    tone: overrides.tone ?? 'atencao',
    text: overrides.text ?? 'Transporte passou do limite em R$ 150,00.',
  }
}

const PROPS = {
  nomeUsuario: 'Rafael',
  email: 'rafael@exemplo.com',
}

describe('NorteView', () => {
  it('lista todos os insights', () => {
    render(
      <NorteView
        {...PROPS}
        insights={[
          insight({ id: 'a', text: 'Primeiro.' }),
          insight({ id: 'b', text: 'Segundo.' }),
          insight({ id: 'c', text: 'Terceiro.' }),
        ]}
      />,
    )

    expect(screen.getByText('Primeiro.')).toBeInTheDocument()
    expect(screen.getByText('Segundo.')).toBeInTheDocument()
    expect(screen.getByText('Terceiro.')).toBeInTheDocument()
  })

  it('mostra estado vazio numa conta sem dados', () => {
    render(<NorteView {...PROPS} insights={[]} />)

    expect(screen.getByText(/ainda não tem dados suficientes/i)).toBeInTheDocument()
  })

  // Projeção, simulador e planos são os Sub-projetos 7, 8 e 9. O layout
  // fica fiel desde já, desabilitado — mesmo padrão do BudgetCard no
  // Sub-projeto 3 e dos três painéis Echo.
  it('mostra os blocos futuros como em breve', () => {
    render(<NorteView {...PROPS} insights={[insight()]} />)

    expect(screen.getAllByText('em breve').length).toBeGreaterThanOrEqual(3)
    expect(screen.getByText('Projeção de saldo')).toBeInTheDocument()
    expect(screen.getByText('Simulador de cenários')).toBeInTheDocument()
    expect(screen.getByText('Planos de ação')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- NorteView`
Expected: FAIL com `Failed to resolve import "./NorteView"`

- [ ] **Step 3: Criar a view**

Criar `app/(app)/norte/NorteView.tsx`:

```tsx
import { Card, CardEyebrow, CardTitle } from '@/components/ui/Card'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { InsightItem } from '@/components/copilot/InsightItem'
import type { Insight } from '@/lib/copilot/types'

/**
 * Bloco desenhado no Dashboard v2 mas ainda sem dono implementado. Mesmo
 * padrão que este projeto já usou quatro vezes: layout fiel, desabilitado,
 * e o sub-projeto dono preenche depois.
 */
function BlocoFuturo({ titulo, descricao }: { titulo: string; descricao: string }) {
  return (
    <Card className="opacity-60">
      <div
        role="group"
        aria-label={titulo}
        aria-disabled="true"
        className="flex items-center justify-between gap-2"
      >
        <CardTitle>{titulo}</CardTitle>
        <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold text-ink-faint">
          em breve
        </span>
      </div>
      <div className="mt-3 text-[13px] text-ink-soft">{descricao}</div>
    </Card>
  )
}

export function NorteView({
  insights,
  nomeUsuario,
  email,
}: {
  insights: Insight[]
  nomeUsuario: string
  email: string
}) {
  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Echo"
        subtitulo="Seu copiloto financeiro"
        nomeUsuario={nomeUsuario}
        email={email}
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>O que o Echo notou</CardEyebrow>
        <Card>
          {insights.length === 0 ? (
            <div className="text-[13px] text-ink-soft">
              O Echo ainda não tem dados suficientes para comentar suas finanças.
              Cadastre contas, transações e limites para começar.
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {insights.map((insight) => (
                <InsightItem key={insight.id} insight={insight} />
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section className="flex flex-col gap-3 pb-2.5">
        <CardEyebrow>Em construção</CardEyebrow>
        <BlocoFuturo
          titulo="Projeção de saldo"
          descricao="O Echo vai projetar seu saldo até o fim do mês, marcando salário e faturas."
        />
        <BlocoFuturo
          titulo="Simulador de cenários"
          descricao="Simule comprar, parcelar, reduzir, investir ou antecipar, e veja o impacto."
        />
        <BlocoFuturo
          titulo="Planos de ação"
          descricao="O Echo vai propor planos a partir do que encontrar nos seus dados."
        />
      </section>
    </div>
  )
}
```

`CabecalhoPagina` aceita `titulo`, `subtitulo`, `nomeUsuario`, `email` e `acoes` (opcional) — ver `components/layout/CabecalhoPagina.tsx:29-35`. Esta tela não tem ação de cabeçalho, então `acoes` fica de fora.

- [ ] **Step 4: Substituir a página**

Substituir `app/(app)/norte/page.tsx` inteiro. Espelha `app/(app)/metas/page.tsx`: um `Promise.all`, o `requireProfile`, e a montagem da entrada:

```tsx
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { listCategories } from '@/lib/db/categories'
import { listGoals, listContributions } from '@/lib/db/goals'
import { currentBudgetLimits } from '@/lib/db/budgets'
import { listCreditCards } from '@/lib/db/creditCards'
import { findTransactionsInRange } from '@/lib/db/reports'
import { todayLocal } from '@/lib/utils/todayLocal'
import { startOfMonth, endOfMonth, previousMonth, lastNMonths } from '@/lib/finance/period'
import { computeGoalProgress } from '@/lib/finance/goals'
import { computeBudgetUsage } from '@/lib/finance/budgets'
import { compareCategories } from '@/lib/finance/categoryStats'
import { computeTotals } from '@/lib/finance/transactions'
import { computeCardSummary } from '@/lib/finance/creditCards'
import { computeInsights, insightsForSurface } from '@/lib/copilot/insights'
import { requireProfile } from '../requireProfile'
import { NorteView } from './NorteView'

/** Mesma janela de ritmo que a tela de Metas usa. */
const PACE_MONTHS = 3

export default async function NortePage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = todayLocal()
  const currentMonth = startOfMonth(today)
  const previousMonthDate = previousMonth(today)
  const paceStart = lastNMonths(today, PACE_MONTHS)[0]

  const [goals, contributions, limits, categories, cards, transactions, profileRow] =
    await Promise.all([
      listGoals(userId),
      listContributions(userId, paceStart),
      currentBudgetLimits(userId, currentMonth),
      listCategories(userId),
      listCreditCards(userId),
      // Cobre o mês atual e o anterior de uma vez: a comparação de
      // categorias precisa dos dois.
      findTransactionsInRange(userId, previousMonthDate, endOfMonth(today)),
      getProfile(userId),
    ])

  const profile = await requireProfile(userId, profileRow)

  const currentMonthTx = transactions.filter((t) => t.date >= currentMonth)
  const previousMonthTx = transactions.filter((t) => t.date < currentMonth)

  const categoryNames = new Map(categories.map((category) => [category.id, category.nome]))

  const usages = computeBudgetUsage(limits, currentMonthTx)

  const progresses = goals.map((goal) =>
    computeGoalProgress(
      {
        id: goal.id,
        name: goal.name,
        targetAmount: goal.targetAmount,
        currentAmount: goal.currentAmount,
        deadline: goal.deadline,
        completed: goal.completed,
        createdAt: goal.createdAt,
      },
      contributions,
      today,
    ),
  )
  const goalNames = new Map(goals.map((goal) => [goal.id, goal.name]))

  const cardTx = currentMonthTx
    .filter((t) => t.creditCardId !== null)
    .map((t) => ({
      creditCardId: t.creditCardId!,
      date: t.date,
      amount: t.amount,
      kind: t.kind,
    }))

  // CardSummary já carrega o ciclo — não precisa chamar currentInvoiceCycle
  // de novo só para pegar o vencimento.
  const cardInputs = cards.map((card) => {
    const summary = computeCardSummary(
      {
        id: card.id,
        name: card.name,
        limit: card.limit,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
      },
      cardTx,
      today,
    )
    return {
      cardName: card.name,
      usagePct: summary.usagePct,
      available: summary.available,
      dueOn: summary.cycle.dueOn,
    }
  })

  const totais = computeTotals(currentMonthTx.map((t) => ({ valor: t.amount, tipo: t.kind })))

  const insights = computeInsights(
    {
      budgets: usages.map((usage) => ({
        categoryName: categoryNames.get(usage.categoryId) ?? 'Sem categoria',
        usagePct: usage.usagePct,
        available: usage.available,
        exceeded: usage.exceeded,
      })),
      cards: cardInputs,
      goals: progresses.map((progress) => ({
        goalName: goalNames.get(progress.goalId) ?? 'Meta',
        pct: progress.pct,
        remaining: progress.remaining,
        status: progress.status,
      })),
      categories: compareCategories(currentMonthTx, previousMonthTx).map((comparison) => ({
        categoryName: categoryNames.get(comparison.categoryId) ?? 'Sem categoria',
        deltaPct: comparison.deltaPct,
      })),
      monthTotals: { totalIn: totais.totalIn, totalOut: totais.totalOut },
      currency: profile.moedaBase,
    },
    today,
  )

  return (
    <NorteView
      insights={insightsForSurface(insights, 'norte')}
      nomeUsuario={profile.nome}
      email={session.user!.email ?? ''}
    />
  )
}
```

Assinaturas conferidas contra o código: `computeCardSummary(card: CreditCardInput, transactions: CardTransaction[], today: Date): CardSummary` (`lib/finance/creditCards.ts:32`), e `listCreditCards(userId)` devolve `CreditCardRow[]` com `id`, `name`, `brand`, `accountId`, `accountName`, `limit`, `closingDay`, `dueDay` (`lib/db/creditCards.ts:7-16`).

- [ ] **Step 5: Rodar tudo**

Run: `npm test && npx tsc --noEmit && npm run lint`
Expected: PASS, 0 errors / 0 warnings

- [ ] **Step 6: Commit**

```bash
git add app/(app)/norte
git commit -m "feat: monta a tela do Echo com a lista de insights"
```

---

## Task 11: E2E

**Files:**
- Create: `e2e/norte.spec.ts`

**Interfaces:**
- Consumes: a aplicação inteira

- [ ] **Step 1: Escrever o teste E2E**

Criar `e2e/norte.spec.ts`:

```ts
import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function uniqueEmail() {
  return `teste-norte-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

async function signUpAndOnboard(page: Page, email: string) {
  await page.goto('/login')
  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.getByPlaceholder('seu@email.com').fill(email)
  await page.getByPlaceholder('Senha').fill('senha-de-teste-123')
  await page.getByRole('button', { name: 'Criar conta grátis' }).click()

  await expect(page).toHaveURL('/boas-vindas')
  await page.getByRole('link', { name: 'Vamos te conhecer' }).click()
  await page.getByPlaceholder('Seu nome').fill('Rafael')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'R$ BRL' }).click()
  await page.getByRole('button', { name: '🇧🇷 Brasil' }).click()
  await page.getByRole('button', { name: 'Organizar meus gastos' }).click()
  await page.getByRole('button', { name: 'Não, é variável' }).click()
  await page.getByRole('button', { name: 'Prefiro fazer isso depois' }).click()
  await page.getByRole('button', { name: 'Ir para o Dashboard' }).click()
  await expect(page).toHaveURL('/dashboard')
}

test.afterAll(async () => {
  await prisma.$disconnect()
})

test('conta nova mostra o estado vazio do Echo', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())

  await page.goto('/norte')

  await expect(page.getByText(/ainda não tem dados suficientes/i)).toBeVisible()
  // Os blocos dos Sub-projetos 7, 8 e 9 aparecem desde já, desabilitados.
  await expect(page.getByText('Projeção de saldo')).toBeVisible()
})

test('o Echo comenta um limite estourado', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  const user = await prisma.user.findUniqueOrThrow({ where: { email } })
  const conta = await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      instituicao: 'Nubank',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      saldoAtual: 500_000,
    },
  })
  const categoria = await prisma.category.create({
    data: {
      userId: user.id,
      nome: 'Transporte',
      icone: '🚗',
      cor: 'oklch(58% 0.16 25)',
      tipo: 'DESPESA',
    },
  })

  const hoje = new Date()
  const mesReferencia = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1))

  // O campo é valorMensal, não valor — ver prisma/schema.prisma:254.
  await prisma.budget.create({
    data: { userId: user.id, categoryId: categoria.id, valorMensal: 20_000, mesReferencia },
  })
  await prisma.transaction.create({
    data: {
      userId: user.id,
      accountId: conta.id,
      categoryId: categoria.id,
      descricao: 'Combustível',
      valor: 35_000,
      tipo: 'DESPESA',
      status: 'CONFIRMADA',
      data: new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 5)),
    },
  })

  await page.goto('/norte')

  await expect(page.getByText(/Transporte passou do limite/)).toBeVisible()

  // A mesma regra serve o Dashboard — é o ponto do escopo por superfície.
  await page.goto('/dashboard')
  await expect(page.getByText(/Transporte passou do limite/)).toBeVisible()
})
```

Campos do Prisma conferidos contra `prisma/schema.prisma`: `Budget` usa `valorMensal` e `mesReferencia` (linhas 254-255); `Transaction` usa `data`, `valor`, `descricao`, `tipo`, `status` (linhas 203-207).

- [ ] **Step 2: Rodar o E2E**

Run: `npm run test:e2e -- norte`
Expected: PASS, 2/2

- [ ] **Step 3: Rodar a suíte inteira**

Run: `npm test && npm run test:e2e && npx tsc --noEmit && npm run lint`
Expected: tudo verde, 0 errors / 0 warnings

- [ ] **Step 4: Commit**

```bash
git add e2e/norte.spec.ts
git commit -m "test: adiciona E2E da tela do Echo"
```
