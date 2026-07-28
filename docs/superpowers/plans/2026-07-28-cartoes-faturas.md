# Cartões e faturas (Sub-projeto 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar `/cartoes` — hoje `<EmConstrucao />` — na tela do `Dashboard v2`: fatura aberta por cartão, uso do limite, fechamento/vencimento, parcelas futuras e resumo geral; mais o modal de adicionar cartão e a detecção de parcelamento na importação de fatura.

**Architecture:** Funções puras em `lib/finance/` calculam o ciclo da fatura e as agregações; `lib/db/` é o único ponto de Prisma; a detecção de `Parcela N/M` é uma função pura em `lib/import/`, separada do parser do banco. A tela é Server Component, com um único Client Component (o modal de novo cartão) chamando Server Action.

**Tech Stack:** Next.js (App Router), React 19, TypeScript strict, Prisma 7, Vitest + Testing Library, Playwright. Nenhuma dependência nova.

## Global Constraints

- **Nenhuma mudança de schema Prisma.** `CreditCard` e `Installment` já existem.
- **Idioma:** português apenas no que o usuário lê (interface, rótulos, rotas). Funções, tipos, variáveis, parâmetros e nomes de arquivo em inglês. Comentários em português. Campos do schema Prisma (`nome`, `valor`, `limite`, `diaFechamento`…) permanecem em português — são o schema.
- Valores monetários são inteiros em centavos (`Int`), nunca ponto flutuante.
- `Transaction.valor` é sempre positivo; o sinal vem de `tipo`.
- **Só transações `status: 'CONFIRMADA'`** entram no valor da fatura e na contagem de parcelas vistas.
- Toda fronteira de data usa **getters UTC** (`getUTCDate`, `getUTCMonth`, `getUTCFullYear`, `Date.UTC`). "Hoje" vem de `todayLocal()`.
- `lib/finance/` e `lib/import/` não importam React nem Prisma.
- Componentes nunca chamam Prisma direto. Passam por `lib/db/`.
- TypeScript `strict`. Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- Funções puras são **totais**: nunca lançam; entrada vazia devolve estrutura zerada; divisão por zero devolve 0.
- Nenhuma dependência nova no `package.json`.

Spec completa em `docs/superpowers/specs/2026-07-28-cartoes-faturas-design.md`.

---

## Estrutura de arquivos

```
lib/finance/
  invoice.ts          invoice.test.ts        ciclo da fatura (fonte única da regra)
  creditCards.ts      creditCards.test.ts    fatura por cartão + KPIs do topo
  installments.ts     installments.test.ts   parcelas restantes, comprometido

lib/import/
  parcelamento.ts     parcelamento.test.ts   parseInstallmentLabel

lib/db/
  creditCards.ts      creditCards.test.ts    (integração)
  installments.ts     installments.test.ts   (integração)
  imports.ts          (modificar) LinhaParaGravar ganha installmentId

app/api/importacoes/upload/
  route.ts            (modificar) detecta parcelamento em importação de fatura

app/(app)/cartoes/
  page.tsx            CardsSummary.tsx       CreditCardItem.tsx
  UpcomingInstallments.tsx                   EchoInsightsPanel.tsx
  NewCardModal.tsx    actions.ts
  (+ .test.tsx dos componentes com lógica)

e2e/
  cartoes.spec.ts
```

---

## Task 1: Ciclo da fatura

**Files:**
- Create: `lib/finance/invoice.ts`
- Test: `lib/finance/invoice.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `interface CreditCardInput { id: string; name: string; limit: number; closingDay: number; dueDay: number }`
  - `interface InvoiceCycle { from: Date; closesOn: Date; dueOn: Date }`
  - `dayInMonth(year: number, monthIndex: number, day: number): Date`
  - `currentInvoiceCycle(card: CreditCardInput, today: Date): InvoiceCycle`
  - `daysUntil(date: Date, today: Date): number`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/invoice.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { currentInvoiceCycle, dayInMonth, daysUntil, type CreditCardInput } from './invoice'

function card(overrides: Partial<CreditCardInput> = {}): CreditCardInput {
  return {
    id: overrides.id ?? 'card-1',
    name: overrides.name ?? 'Cartão Nubank',
    limit: overrides.limit ?? 500_000,
    closingDay: overrides.closingDay ?? 20,
    dueDay: overrides.dueDay ?? 27,
  }
}

describe('dayInMonth', () => {
  it('devolve o dia pedido quando ele existe no mês', () => {
    expect(dayInMonth(2026, 6, 20)).toEqual(new Date('2026-07-20T00:00:00Z'))
  })

  it('limita ao último dia real do mês', () => {
    // Fevereiro de 2026 tem 28 dias; pedir 31 devolve 28.
    expect(dayInMonth(2026, 1, 31)).toEqual(new Date('2026-02-28T00:00:00Z'))
  })

  it('acerta fevereiro em ano bissexto', () => {
    expect(dayInMonth(2024, 1, 31)).toEqual(new Date('2024-02-29T00:00:00Z'))
  })

  it('atravessa a virada de ano com índice de mês fora da faixa', () => {
    expect(dayInMonth(2026, 12, 15)).toEqual(new Date('2027-01-15T00:00:00Z'))
  })
})

describe('currentInvoiceCycle', () => {
  it('antes do fechamento, a fatura fecha neste mês', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-07-10T00:00:00Z'))

    expect(ciclo.closesOn).toEqual(new Date('2026-07-20T00:00:00Z'))
    expect(ciclo.from).toEqual(new Date('2026-06-21T00:00:00Z'))
    expect(ciclo.dueOn).toEqual(new Date('2026-07-27T00:00:00Z'))
  })

  it('depois do fechamento, a fatura aberta fecha no mês seguinte', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-07-28T00:00:00Z'))

    expect(ciclo.from).toEqual(new Date('2026-07-21T00:00:00Z'))
    expect(ciclo.closesOn).toEqual(new Date('2026-08-20T00:00:00Z'))
    expect(ciclo.dueOn).toEqual(new Date('2026-08-27T00:00:00Z'))
  })

  it('no próprio dia do fechamento, a fatura ainda é a que fecha hoje', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-07-20T00:00:00Z'))
    expect(ciclo.closesOn).toEqual(new Date('2026-07-20T00:00:00Z'))
  })

  it('vencimento antes do fechamento cai no mês seguinte ao fechamento', () => {
    // Fecha dia 28, vence dia 5: a fatura que fecha em 28/jul vence em 5/ago.
    const ciclo = currentInvoiceCycle(
      card({ closingDay: 28, dueDay: 5 }),
      new Date('2026-07-10T00:00:00Z'),
    )

    expect(ciclo.closesOn).toEqual(new Date('2026-07-28T00:00:00Z'))
    expect(ciclo.dueOn).toEqual(new Date('2026-08-05T00:00:00Z'))
  })

  it('fechamento dia 31 cai no último dia real de fevereiro', () => {
    const ciclo = currentInvoiceCycle(
      card({ closingDay: 31, dueDay: 10 }),
      new Date('2026-02-10T00:00:00Z'),
    )

    expect(ciclo.closesOn).toEqual(new Date('2026-02-28T00:00:00Z'))
  })

  it('atravessa a virada de ano', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-12-28T00:00:00Z'))

    expect(ciclo.closesOn).toEqual(new Date('2027-01-20T00:00:00Z'))
    expect(ciclo.dueOn).toEqual(new Date('2027-01-27T00:00:00Z'))
  })

  it('a janela começa no dia seguinte ao fechamento anterior', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-07-10T00:00:00Z'))
    // Fechou em 20/jun, então a janela começa em 21/jun.
    expect(ciclo.from).toEqual(new Date('2026-06-21T00:00:00Z'))
  })
})

describe('daysUntil', () => {
  it('conta os dias que faltam', () => {
    expect(daysUntil(new Date('2026-07-27T00:00:00Z'), new Date('2026-07-20T00:00:00Z'))).toBe(7)
  })

  it('devolve 0 no próprio dia', () => {
    expect(daysUntil(new Date('2026-07-20T00:00:00Z'), new Date('2026-07-20T00:00:00Z'))).toBe(0)
  })

  it('devolve negativo para data passada', () => {
    expect(daysUntil(new Date('2026-07-18T00:00:00Z'), new Date('2026-07-20T00:00:00Z'))).toBe(-2)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- invoice`
Expected: FAIL — "Failed to resolve import './invoice'"

- [ ] **Step 3: Implementar `lib/finance/invoice.ts`**

```ts
/**
 * Fonte única da regra do ciclo de fatura. O valor da fatura, o "próximo
 * vencimento" do resumo e a janela de datas da consulta ao banco derivam
 * todos daqui — se a regra fosse reimplementada em cada um, divergiriam na
 * virada do mês. Mesma razão de `period.ts` no Sub-projeto 3.
 */

export interface CreditCardInput {
  id: string
  name: string
  limit: number
  closingDay: number
  dueDay: number
}

export interface InvoiceCycle {
  /** Primeiro dia da janela da fatura aberta (UTC). */
  from: Date
  /** Dia de fechamento desta fatura (UTC), inclusive na janela. */
  closesOn: Date
  /** Vencimento correspondente (UTC). */
  dueOn: Date
}

const ONE_DAY_MS = 86_400_000

/**
 * Um dia dentro de um mês, limitado ao último dia real: dia 31 em fevereiro
 * vira 28 (ou 29 em ano bissexto). `Date.UTC(ano, mes + 1, 0)` já devolve o
 * último dia do mês pedido, então é ele quem define o teto.
 *
 * `monthIndex` fora de 0–11 é aceito de propósito: `Date.UTC` normaliza, o
 * que faz a virada de ano funcionar sem caso especial.
 */
export function dayInMonth(year: number, monthIndex: number, day: number): Date {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, monthIndex, Math.min(day, lastDay)))
}

export function currentInvoiceCycle(card: CreditCardInput, today: Date): InvoiceCycle {
  const thisMonthClosing = dayInMonth(today.getUTCFullYear(), today.getUTCMonth(), card.closingDay)

  // No próprio dia do fechamento a fatura ainda é a que fecha hoje — uma
  // compra feita hoje entra nela, não na seguinte.
  const closesOn =
    today > thisMonthClosing
      ? dayInMonth(today.getUTCFullYear(), today.getUTCMonth() + 1, card.closingDay)
      : thisMonthClosing

  const previousClosing = dayInMonth(
    closesOn.getUTCFullYear(),
    closesOn.getUTCMonth() - 1,
    card.closingDay,
  )
  const from = new Date(previousClosing.getTime() + ONE_DAY_MS)

  // Vencimento menor que fechamento significa vencer no mês seguinte ao
  // fechamento — é o cartão que fecha dia 28 e vence dia 5.
  const dueMonthOffset = card.dueDay < card.closingDay ? 1 : 0
  const dueOn = dayInMonth(
    closesOn.getUTCFullYear(),
    closesOn.getUTCMonth() + dueMonthOffset,
    card.dueDay,
  )

  return { from, closesOn, dueOn }
}

export function daysUntil(date: Date, today: Date): number {
  return Math.round((date.getTime() - today.getTime()) / ONE_DAY_MS)
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- invoice`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/invoice.ts lib/finance/invoice.test.ts
git commit -m "feat: adiciona ciclo de fatura de cartão de crédito"
```

---

## Task 2: Fatura por cartão e resumo geral

**Files:**
- Create: `lib/finance/creditCards.ts`
- Test: `lib/finance/creditCards.test.ts`

**Interfaces:**
- Consumes: `currentInvoiceCycle`, `CreditCardInput`, `InvoiceCycle` de `./invoice`
- Produces:
  - `interface CardTransaction { creditCardId: string; date: Date; amount: number; kind: 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA' }`
  - `interface CardSummary { cardId: string; invoiceTotal: number; usagePct: number; available: number; needsAttention: boolean; cycle: InvoiceCycle }`
  - `interface CardsOverview { totalInvoices: number; totalAvailable: number; totalCommitted: number; nextDue: { cardId: string; dueOn: Date } | null }`
  - `computeCardSummary(card: CreditCardInput, transactions: CardTransaction[], today: Date): CardSummary`
  - `computeCardsOverview(summaries: CardSummary[], committed: number): CardsOverview`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/creditCards.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { computeCardSummary, computeCardsOverview, type CardTransaction } from './creditCards'
import type { CreditCardInput } from './invoice'

const TODAY = new Date('2026-07-10T00:00:00Z')

function card(overrides: Partial<CreditCardInput> = {}): CreditCardInput {
  return {
    id: overrides.id ?? 'card-1',
    name: overrides.name ?? 'Cartão Nubank',
    limit: overrides.limit ?? 100_000,
    closingDay: overrides.closingDay ?? 20,
    dueDay: overrides.dueDay ?? 27,
  }
}

function tx(overrides: Partial<CardTransaction> = {}): CardTransaction {
  return {
    creditCardId: overrides.creditCardId ?? 'card-1',
    date: overrides.date ?? new Date('2026-07-05T00:00:00Z'),
    amount: overrides.amount ?? 10_000,
    kind: overrides.kind ?? 'DESPESA',
  }
}

describe('computeCardSummary', () => {
  it('devolve fatura zerada sem transações', () => {
    const summary = computeCardSummary(card(), [], TODAY)

    expect(summary.invoiceTotal).toBe(0)
    expect(summary.usagePct).toBe(0)
    expect(summary.available).toBe(100_000)
    expect(summary.needsAttention).toBe(false)
  })

  it('soma as despesas da janela', () => {
    const summary = computeCardSummary(card(), [tx({ amount: 30_000 }), tx({ amount: 5_000 })], TODAY)
    expect(summary.invoiceTotal).toBe(35_000)
  })

  it('estorno (RECEITA) reduz a fatura', () => {
    const summary = computeCardSummary(
      card(),
      [tx({ amount: 30_000 }), tx({ amount: 10_000, kind: 'RECEITA' })],
      TODAY,
    )
    expect(summary.invoiceTotal).toBe(20_000)
  })

  it('ignora TRANSFERENCIA', () => {
    const summary = computeCardSummary(card(), [tx({ amount: 50_000, kind: 'TRANSFERENCIA' })], TODAY)
    expect(summary.invoiceTotal).toBe(0)
  })

  it('ignora transação de outro cartão', () => {
    const summary = computeCardSummary(card(), [tx({ creditCardId: 'card-2', amount: 90_000 })], TODAY)
    expect(summary.invoiceTotal).toBe(0)
  })

  it('ignora transação anterior à janela', () => {
    // A janela começa em 21/jun; 15/jun ficou na fatura anterior.
    const summary = computeCardSummary(
      card(),
      [tx({ date: new Date('2026-06-15T00:00:00Z'), amount: 90_000 })],
      TODAY,
    )
    expect(summary.invoiceTotal).toBe(0)
  })

  it('inclui transação exatamente no dia do fechamento', () => {
    const summary = computeCardSummary(
      card(),
      [tx({ date: new Date('2026-07-20T00:00:00Z'), amount: 7_000 })],
      TODAY,
    )
    expect(summary.invoiceTotal).toBe(7_000)
  })

  it('calcula percentual de uso e disponível', () => {
    const summary = computeCardSummary(card({ limit: 100_000 }), [tx({ amount: 25_000 })], TODAY)

    expect(summary.usagePct).toBe(25)
    expect(summary.available).toBe(75_000)
  })

  it('liga a atenção em exatamente 80% do limite', () => {
    const summary = computeCardSummary(card({ limit: 100_000 }), [tx({ amount: 80_000 })], TODAY)
    expect(summary.needsAttention).toBe(true)
  })

  it('não liga a atenção em 79%', () => {
    const summary = computeCardSummary(card({ limit: 100_000 }), [tx({ amount: 79_000 })], TODAY)
    expect(summary.needsAttention).toBe(false)
  })

  it('não divide por zero quando o limite é zero', () => {
    const summary = computeCardSummary(card({ limit: 0 }), [tx({ amount: 5_000 })], TODAY)

    expect(summary.usagePct).toBe(0)
    expect(Number.isNaN(summary.usagePct)).toBe(false)
  })

  it('não devolve percentual negativo quando a fatura fica negativa', () => {
    // Estorno maior que os gastos: não se deve nada, então 0% usado.
    const summary = computeCardSummary(
      card({ limit: 100_000 }),
      [tx({ amount: 5_000 }), tx({ amount: 20_000, kind: 'RECEITA' })],
      TODAY,
    )

    expect(summary.invoiceTotal).toBe(-15_000)
    expect(summary.usagePct).toBe(0)
  })
})

describe('computeCardsOverview', () => {
  it('devolve tudo zerado sem cartões', () => {
    expect(computeCardsOverview([], 0)).toEqual({
      totalInvoices: 0,
      totalAvailable: 0,
      totalCommitted: 0,
      nextDue: null,
    })
  })

  it('soma faturas e limite disponível de todos os cartões', () => {
    const a = computeCardSummary(card({ id: 'a', limit: 100_000 }), [tx({ creditCardId: 'a', amount: 30_000 })], TODAY)
    const b = computeCardSummary(card({ id: 'b', limit: 200_000 }), [tx({ creditCardId: 'b', amount: 50_000 })], TODAY)

    const overview = computeCardsOverview([a, b], 0)

    expect(overview.totalInvoices).toBe(80_000)
    expect(overview.totalAvailable).toBe(220_000)
  })

  it('escolhe o vencimento mais próximo', () => {
    const early = computeCardSummary(card({ id: 'early', dueDay: 5, closingDay: 1 }), [], TODAY)
    const late = computeCardSummary(card({ id: 'late', dueDay: 27, closingDay: 20 }), [], TODAY)

    const overview = computeCardsOverview([late, early], 0)

    expect(overview.nextDue?.cardId).toBe('early')
  })

  it('repassa o valor comprometido em parcelas', () => {
    expect(computeCardsOverview([], 45_000).totalCommitted).toBe(45_000)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- finance/creditCards`
Expected: FAIL — "Failed to resolve import './creditCards'"

- [ ] **Step 3: Implementar `lib/finance/creditCards.ts`**

```ts
import { currentInvoiceCycle, type CreditCardInput, type InvoiceCycle } from './invoice'

export interface CardTransaction {
  creditCardId: string
  date: Date
  amount: number
  kind: 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA'
}

export interface CardSummary {
  cardId: string
  invoiceTotal: number
  usagePct: number
  available: number
  needsAttention: boolean
  cycle: InvoiceCycle
}

export interface CardsOverview {
  totalInvoices: number
  totalAvailable: number
  totalCommitted: number
  nextDue: { cardId: string; dueOn: Date } | null
}

/**
 * Limiar da tag "atenção". Número escolhido, não derivado — fica aqui, num
 * lugar só, para ser fácil de ajustar.
 */
const ATTENTION_USAGE_PCT = 80

export function computeCardSummary(
  card: CreditCardInput,
  transactions: CardTransaction[],
  today: Date,
): CardSummary {
  const cycle = currentInvoiceCycle(card, today)

  let invoiceTotal = 0
  for (const transaction of transactions) {
    if (transaction.creditCardId !== card.id) continue
    if (transaction.date < cycle.from) continue
    if (transaction.date > cycle.closesOn) continue

    // Numa fatura, RECEITA é estorno ou pagamento recebido — reduz o que se
    // deve. TRANSFERENCIA não é gasto de fatura e fica de fora.
    if (transaction.kind === 'DESPESA') invoiceTotal += transaction.amount
    if (transaction.kind === 'RECEITA') invoiceTotal -= transaction.amount
  }

  // Fatura negativa (estorno maior que os gastos) significa não dever nada,
  // então 0% usado — percentual negativo quebraria a barra da interface.
  const rawPct = card.limit === 0 ? 0 : Math.round((invoiceTotal / card.limit) * 100)
  const usagePct = Math.max(0, rawPct)

  return {
    cardId: card.id,
    invoiceTotal,
    usagePct,
    available: card.limit - invoiceTotal,
    needsAttention: usagePct >= ATTENTION_USAGE_PCT,
    cycle,
  }
}

export function computeCardsOverview(
  summaries: CardSummary[],
  committed: number,
): CardsOverview {
  let totalInvoices = 0
  let totalAvailable = 0
  let nextDue: { cardId: string; dueOn: Date } | null = null

  for (const summary of summaries) {
    totalInvoices += summary.invoiceTotal
    totalAvailable += summary.available

    if (nextDue === null || summary.cycle.dueOn < nextDue.dueOn) {
      nextDue = { cardId: summary.cardId, dueOn: summary.cycle.dueOn }
    }
  }

  return { totalInvoices, totalAvailable, totalCommitted: committed, nextDue }
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- finance/creditCards`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/creditCards.ts lib/finance/creditCards.test.ts
git commit -m "feat: adiciona cálculo de fatura por cartão e resumo geral"
```

---

## Task 3: Parcelas restantes e valor comprometido

**Files:**
- Create: `lib/finance/installments.ts`
- Test: `lib/finance/installments.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `interface InstallmentInput { id: string; creditCardId: string; description: string; totalCount: number; installmentAmount: number; seenCount: number }`
  - `interface UpcomingInstallment { id; description; creditCardId; nextNumber; totalCount; remainingCount; remainingAmount; installmentAmount }`
  - `upcomingInstallments(items: InstallmentInput[]): UpcomingInstallment[]`
  - `committedAmount(items: InstallmentInput[]): number`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/installments.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { upcomingInstallments, committedAmount, type InstallmentInput } from './installments'

function item(overrides: Partial<InstallmentInput> = {}): InstallmentInput {
  return {
    id: overrides.id ?? 'inst-1',
    creditCardId: overrides.creditCardId ?? 'card-1',
    description: overrides.description ?? 'Shopee *Webcontinental',
    totalCount: overrides.totalCount ?? 5,
    installmentAmount: overrides.installmentAmount ?? 7_659,
    seenCount: overrides.seenCount ?? 2,
  }
}

describe('upcomingInstallments', () => {
  it('devolve lista vazia sem parcelamentos', () => {
    expect(upcomingInstallments([])).toEqual([])
  })

  it('calcula a próxima parcela e o que falta', () => {
    const [row] = upcomingInstallments([item({ totalCount: 5, seenCount: 2, installmentAmount: 10_000 })])

    expect(row.nextNumber).toBe(3)
    expect(row.remainingCount).toBe(3)
    expect(row.remainingAmount).toBe(30_000)
  })

  it('omite parcelamento já quitado', () => {
    expect(upcomingInstallments([item({ totalCount: 5, seenCount: 5 })])).toEqual([])
  })

  it('omite parcelamento com mais parcelas vistas que o total', () => {
    // Não deveria acontecer, mas dado inconsistente não pode virar linha
    // com "restam -1 parcelas".
    expect(upcomingInstallments([item({ totalCount: 3, seenCount: 4 })])).toEqual([])
  })

  it('ordena do maior valor restante para o menor', () => {
    const rows = upcomingInstallments([
      item({ id: 'pequeno', totalCount: 2, seenCount: 1, installmentAmount: 1_000 }),
      item({ id: 'grande', totalCount: 12, seenCount: 1, installmentAmount: 5_000 }),
    ])

    expect(rows.map((r) => r.id)).toEqual(['grande', 'pequeno'])
  })

  it('preserva descrição e cartão', () => {
    const [row] = upcomingInstallments([
      item({ description: 'Smiles Club', creditCardId: 'card-9' }),
    ])

    expect(row.description).toBe('Smiles Club')
    expect(row.creditCardId).toBe('card-9')
  })
})

describe('committedAmount', () => {
  it('devolve 0 sem parcelamentos', () => {
    expect(committedAmount([])).toBe(0)
  })

  it('soma o que falta de todos os parcelamentos', () => {
    const total = committedAmount([
      item({ totalCount: 5, seenCount: 2, installmentAmount: 10_000 }),
      item({ totalCount: 3, seenCount: 1, installmentAmount: 5_000 }),
    ])

    expect(total).toBe(30_000 + 10_000)
  })

  it('não conta parcelamento quitado', () => {
    expect(committedAmount([item({ totalCount: 4, seenCount: 4 })])).toBe(0)
  })

  it('não devolve valor negativo com dado inconsistente', () => {
    expect(committedAmount([item({ totalCount: 2, seenCount: 5 })])).toBe(0)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- finance/installments`
Expected: FAIL — "Failed to resolve import './installments'"

- [ ] **Step 3: Implementar `lib/finance/installments.ts`**

```ts
export interface InstallmentInput {
  id: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  /** Quantas parcelas já apareceram como transação confirmada. */
  seenCount: number
}

export interface UpcomingInstallment {
  id: string
  description: string
  creditCardId: string
  nextNumber: number
  totalCount: number
  remainingCount: number
  remainingAmount: number
  installmentAmount: number
}

/** Nunca negativo: dado inconsistente não pode virar "restam -1 parcelas". */
function remainingCountOf(item: InstallmentInput): number {
  return Math.max(0, item.totalCount - item.seenCount)
}

export function upcomingInstallments(items: InstallmentInput[]): UpcomingInstallment[] {
  return items
    .filter((item) => remainingCountOf(item) > 0)
    .map((item) => {
      const remainingCount = remainingCountOf(item)
      return {
        id: item.id,
        description: item.description,
        creditCardId: item.creditCardId,
        nextNumber: item.seenCount + 1,
        totalCount: item.totalCount,
        remainingCount,
        remainingAmount: remainingCount * item.installmentAmount,
        installmentAmount: item.installmentAmount,
      }
    })
    .sort((a, b) => b.remainingAmount - a.remainingAmount)
}

export function committedAmount(items: InstallmentInput[]): number {
  return items.reduce(
    (total, item) => total + remainingCountOf(item) * item.installmentAmount,
    0,
  )
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- finance/installments`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/installments.ts lib/finance/installments.test.ts
git commit -m "feat: adiciona cálculo de parcelas restantes e valor comprometido"
```

---

## Task 4: Detecção de parcelamento na descrição

**Files:**
- Create: `lib/import/parcelamento.ts`
- Test: `lib/import/parcelamento.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `interface InstallmentLabel { cleanDescription: string; current: number; total: number }`
  - `parseInstallmentLabel(description: string): InstallmentLabel | null`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/import/parcelamento.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { parseInstallmentLabel } from './parcelamento'

describe('parseInstallmentLabel', () => {
  it('lê o formato real do Nubank', () => {
    expect(parseInstallmentLabel('Shopee *Webcontinental - Parcela 2/5')).toEqual({
      cleanDescription: 'Shopee *Webcontinental',
      current: 2,
      total: 5,
    })
  })

  it('lê parcelamento longo', () => {
    expect(parseInstallmentLabel('Smiles Club Smiles - Parcela 6/12')).toEqual({
      cleanDescription: 'Smiles Club Smiles',
      current: 6,
      total: 12,
    })
  })

  it('lê a primeira parcela', () => {
    const result = parseInstallmentLabel('Drog Ultra Popular - Parcela 1/2')
    expect(result?.current).toBe(1)
    expect(result?.total).toBe(2)
  })

  it('devolve null para descrição sem parcelamento', () => {
    expect(parseInstallmentLabel('Mercadinho Sao Luiz')).toBeNull()
  })

  it('devolve null para descrição vazia', () => {
    expect(parseInstallmentLabel('')).toBeNull()
  })

  it('devolve null quando não sobra descrição além do rótulo', () => {
    expect(parseInstallmentLabel('- Parcela 2/5')).toBeNull()
  })

  it('devolve null para total de 1 parcela (não é parcelamento)', () => {
    expect(parseInstallmentLabel('Loja - Parcela 1/1')).toBeNull()
  })

  it('devolve null quando a parcela atual passa do total', () => {
    expect(parseInstallmentLabel('Loja - Parcela 7/5')).toBeNull()
  })

  it('devolve null para parcela zero', () => {
    expect(parseInstallmentLabel('Loja - Parcela 0/5')).toBeNull()
  })

  it('tolera variação de caixa e espaçamento', () => {
    expect(parseInstallmentLabel('Loja   -   parcela 2/4')).toEqual({
      cleanDescription: 'Loja',
      current: 2,
      total: 4,
    })
  })

  it('preserva hífen que faz parte do nome da loja', () => {
    expect(parseInstallmentLabel('Casa-Grande Móveis - Parcela 3/6')).toEqual({
      cleanDescription: 'Casa-Grande Móveis',
      current: 3,
      total: 6,
    })
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- parcelamento`
Expected: FAIL — "Failed to resolve import './parcelamento'"

- [ ] **Step 3: Implementar `lib/import/parcelamento.ts`**

```ts
export interface InstallmentLabel {
  /** Descrição sem o sufixo " - Parcela N/M". */
  cleanDescription: string
  current: number
  total: number
}

/**
 * Vive separado de `parseNubankFatura` de propósito: detectar parcelamento é
 * análise de texto sobre a descrição, mesma natureza de `matchRule`. A
 * convenção "Parcela N/M" aparece em faturas de outros bancos, então
 * separada ela é reaproveitável quando entrar um segundo parser.
 *
 * O `.*?` é preguiçoso e o `$` ancora no fim, então o rótulo casado é sempre
 * o último — um hífen no nome da loja ("Casa-Grande Móveis") fica na
 * descrição em vez de cortá-la.
 */
const INSTALLMENT_PATTERN = /^(.*?)\s*-\s*parcela\s+(\d+)\s*\/\s*(\d+)$/i

export function parseInstallmentLabel(description: string): InstallmentLabel | null {
  const match = INSTALLMENT_PATTERN.exec(description.trim())
  if (!match) return null

  const current = Number(match[2])
  const total = Number(match[3])

  // "1/1" não é parcelamento, e "0/5" ou "7/5" são dado corrompido — em
  // nenhum dos casos faz sentido criar um Installment.
  if (total < 2 || current < 1 || current > total) return null

  const cleanDescription = match[1].trim()
  if (cleanDescription === '') return null

  return { cleanDescription, current, total }
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- parcelamento`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/import/parcelamento.ts lib/import/parcelamento.test.ts
git commit -m "feat: adiciona detecção de parcelamento na descrição da fatura"
```

---

## Task 5: Consultas de cartão em `lib/db/`

**Files:**
- Create: `lib/db/creditCards.ts`
- Test: `lib/db/creditCards.test.ts`

**Interfaces:**
- Consumes: `prisma` de `./client`
- Produces:
  - `interface CreditCardRow { id; name; brand: string | null; accountId; accountName; limit; closingDay; dueDay }`
  - `interface NewCreditCard { userId; accountId; name; brand: string | null; limit; closingDay; dueDay }`
  - `listCreditCards(userId: string): Promise<CreditCardRow[]>`
  - `createCreditCard(data: NewCreditCard): Promise<boolean>`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/db/creditCards.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { listCreditCards, createCreditCard } from './creditCards'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/reports.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/creditCards (integração)', () => {
  let userA: string
  let userB: string
  let accountA: string
  let accountB: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `card-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `card-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const accountARecord = await prisma.account.create({
      data: { userId: userA, nome: 'Conta corrente', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 0 },
    })
    accountA = accountARecord.id

    const accountBRecord = await prisma.account.create({
      data: { userId: userB, nome: 'Conta do outro', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 0 },
    })
    accountB = accountBRecord.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('cria e devolve o cartão traduzido para o domínio em inglês', async () => {
    const created = await createCreditCard({
      userId: userA,
      accountId: accountA,
      name: 'Cartão Nubank',
      brand: 'Mastercard',
      limit: 500_000,
      closingDay: 20,
      dueDay: 27,
    })
    expect(created).toBe(true)

    const cards = await listCreditCards(userA)
    const card = cards.find((c) => c.name === 'Cartão Nubank')

    expect(card).toBeDefined()
    expect(card!.brand).toBe('Mastercard')
    expect(card!.limit).toBe(500_000)
    expect(card!.closingDay).toBe(20)
    expect(card!.dueDay).toBe(27)
    expect(card!.accountName).toBe('Conta corrente')
  })

  it('recusa criar cartão numa conta de outro usuário', async () => {
    const created = await createCreditCard({
      userId: userA,
      accountId: accountB,
      name: 'Cartão alheio',
      brand: null,
      limit: 100_000,
      closingDay: 10,
      dueDay: 20,
    })

    expect(created).toBe(false)
    expect((await listCreditCards(userA)).map((c) => c.name)).not.toContain('Cartão alheio')
  })

  it('não devolve cartão de outro usuário', async () => {
    expect(await listCreditCards(userB)).toEqual([])
  })

  it('não devolve cartão arquivado', async () => {
    const archived = await prisma.creditCard.create({
      data: {
        userId: userA,
        accountId: accountA,
        nome: 'Cartão velho',
        limite: 1_000,
        diaFechamento: 5,
        diaVencimento: 15,
        arquivado: true,
      },
    })

    expect((await listCreditCards(userA)).map((c) => c.name)).not.toContain('Cartão velho')

    await prisma.creditCard.delete({ where: { id: archived.id } })
  })

  it('aceita cartão sem bandeira', async () => {
    await createCreditCard({
      userId: userA,
      accountId: accountA,
      name: 'Cartão sem bandeira',
      brand: null,
      limit: 50_000,
      closingDay: 1,
      dueDay: 10,
    })

    const card = (await listCreditCards(userA)).find((c) => c.name === 'Cartão sem bandeira')
    expect(card!.brand).toBeNull()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Pré-requisito: banco de teste rodando (`docker compose up -d`).

Run: `npm test -- db/creditCards`
Expected: FAIL — "Failed to resolve import './creditCards'"

- [ ] **Step 3: Implementar `lib/db/creditCards.ts`**

```ts
import { prisma } from './client'

/**
 * Tradução dos campos em português do schema para o domínio em inglês —
 * mesmo papel de `lib/db/reports.ts` no Sub-projeto 3.
 */
export interface CreditCardRow {
  id: string
  name: string
  brand: string | null
  accountId: string
  accountName: string
  limit: number
  closingDay: number
  dueDay: number
}

export interface NewCreditCard {
  userId: string
  accountId: string
  name: string
  brand: string | null
  limit: number
  closingDay: number
  dueDay: number
}

export async function listCreditCards(userId: string): Promise<CreditCardRow[]> {
  const cards = await prisma.creditCard.findMany({
    where: { userId, arquivado: false },
    include: { account: true },
    orderBy: { criadoEm: 'asc' },
  })

  return cards.map((card) => ({
    id: card.id,
    name: card.nome,
    brand: card.bandeira,
    accountId: card.accountId,
    accountName: card.account.nome,
    limit: card.limite,
    closingDay: card.diaFechamento,
    dueDay: card.diaVencimento,
  }))
}

/**
 * Devolve false quando a conta não pertence ao usuário — mesma checagem de
 * posse de `createTransaction`: sem ela, uma chamada direta à Server Action
 * poderia pendurar um cartão numa conta de outro usuário e expor o nome dela
 * na listagem.
 */
export async function createCreditCard(data: NewCreditCard): Promise<boolean> {
  const owns = await prisma.account.count({
    where: { id: data.accountId, userId: data.userId },
  })
  if (owns === 0) return false

  await prisma.creditCard.create({
    data: {
      userId: data.userId,
      accountId: data.accountId,
      nome: data.name,
      bandeira: data.brand,
      limite: data.limit,
      diaFechamento: data.closingDay,
      diaVencimento: data.dueDay,
    },
  })

  return true
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- db/creditCards`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 6: Commit**

```bash
git add lib/db/creditCards.ts lib/db/creditCards.test.ts
git commit -m "feat: adiciona consultas e criação de cartão de crédito"
```

---

## Task 6: Consultas de parcelamento em `lib/db/`

**Files:**
- Create: `lib/db/installments.ts`
- Test: `lib/db/installments.test.ts`

**Interfaces:**
- Consumes: `prisma` de `./client`; `dayInMonth` de `@/lib/finance/invoice`
- Produces:
  - `interface InstallmentRow { id; creditCardId; description; totalCount; installmentAmount; seenCount }`
  - `interface FindOrCreateInstallmentInput { userId; creditCardId; description; totalCount; installmentAmount; currentNumber; transactionDate }`
  - `listInstallments(userId: string): Promise<InstallmentRow[]>`
  - `findOrCreateInstallment(input: FindOrCreateInstallmentInput): Promise<string>`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/db/installments.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { listInstallments, findOrCreateInstallment } from './installments'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/installments (integração)', () => {
  let userA: string
  let userB: string
  let cardA: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `inst-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `inst-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const account = await prisma.account.create({
      data: { userId: userA, nome: 'Conta', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 0 },
    })
    const card = await prisma.creditCard.create({
      data: {
        userId: userA,
        accountId: account.id,
        nome: 'Cartão',
        limite: 500_000,
        diaFechamento: 20,
        diaVencimento: 27,
      },
    })
    cardA = card.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('cria o parcelamento e infere valorTotal e primeiraData', async () => {
    const id = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Shopee Webcontinental',
      totalCount: 5,
      installmentAmount: 10_000,
      currentNumber: 3,
      transactionDate: new Date('2026-07-15T00:00:00Z'),
    })

    const record = await prisma.installment.findUniqueOrThrow({ where: { id } })

    expect(record.numeroParcelas).toBe(5)
    // valorTotal é estimado: parcela × total.
    expect(record.valorTotal).toBe(50_000)
    // Parcela 3 em julho significa que a primeira foi em maio.
    expect(record.primeiraData).toEqual(new Date('2026-05-15T00:00:00Z'))
  })

  it('reaproveita o parcelamento existente em vez de criar outro', async () => {
    const first = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Loja Repetida',
      totalCount: 4,
      installmentAmount: 5_000,
      currentNumber: 2,
      transactionDate: new Date('2026-07-10T00:00:00Z'),
    })

    const second = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Loja Repetida',
      totalCount: 4,
      installmentAmount: 5_000,
      currentNumber: 3,
      transactionDate: new Date('2026-08-10T00:00:00Z'),
    })

    expect(second).toBe(first)

    const count = await prisma.installment.count({
      where: { userId: userA, descricao: 'Loja Repetida' },
    })
    expect(count).toBe(1)
  })

  it('trata total de parcelas diferente como compra diferente', async () => {
    const a = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Mesma Loja',
      totalCount: 3,
      installmentAmount: 1_000,
      currentNumber: 1,
      transactionDate: new Date('2026-07-01T00:00:00Z'),
    })
    const b = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Mesma Loja',
      totalCount: 6,
      installmentAmount: 1_000,
      currentNumber: 1,
      transactionDate: new Date('2026-07-01T00:00:00Z'),
    })

    expect(b).not.toBe(a)
  })

  it('limita o dia ao último do mês ao recuar (31 de março → fevereiro)', async () => {
    const id = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Compra Fim de Mês',
      totalCount: 3,
      installmentAmount: 2_000,
      currentNumber: 2,
      transactionDate: new Date('2026-03-31T00:00:00Z'),
    })

    const record = await prisma.installment.findUniqueOrThrow({ where: { id } })
    expect(record.primeiraData).toEqual(new Date('2026-02-28T00:00:00Z'))
  })

  it('conta só as transações CONFIRMADA como parcelas vistas', async () => {
    const id = await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Com Pendente',
      totalCount: 5,
      installmentAmount: 3_000,
      currentNumber: 1,
      transactionDate: new Date('2026-07-05T00:00:00Z'),
    })

    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-07-05T00:00:00Z'),
        valor: 3_000,
        descricao: 'Com Pendente',
        tipo: 'DESPESA',
        status: 'CONFIRMADA',
        creditCardId: cardA,
        installmentId: id,
      },
    })
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-08-05T00:00:00Z'),
        valor: 3_000,
        descricao: 'Com Pendente',
        tipo: 'DESPESA',
        status: 'PENDENTE_REVISAO',
        creditCardId: cardA,
        installmentId: id,
      },
    })

    const row = (await listInstallments(userA)).find((i) => i.description === 'Com Pendente')

    expect(row).toBeDefined()
    expect(row!.seenCount).toBe(1)
    expect(row!.installmentAmount).toBe(3_000)
  })

  it('não lista parcelamento sem nenhuma transação confirmada', async () => {
    await findOrCreateInstallment({
      userId: userA,
      creditCardId: cardA,
      description: 'Orfao Sem Transacao',
      totalCount: 3,
      installmentAmount: 1_000,
      currentNumber: 1,
      transactionDate: new Date('2026-07-01T00:00:00Z'),
    })

    const descriptions = (await listInstallments(userA)).map((i) => i.description)
    expect(descriptions).not.toContain('Orfao Sem Transacao')
  })

  it('não devolve parcelamento de outro usuário', async () => {
    expect(await listInstallments(userB)).toEqual([])
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- db/installments`
Expected: FAIL — "Failed to resolve import './installments'"

- [ ] **Step 3: Implementar `lib/db/installments.ts`**

```ts
import { dayInMonth } from '@/lib/finance/invoice'
import { prisma } from './client'

export interface InstallmentRow {
  id: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  /** Parcelas já vistas: transações CONFIRMADA ligadas a este parcelamento. */
  seenCount: number
}

export interface FindOrCreateInstallmentInput {
  userId: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  currentNumber: number
  transactionDate: Date
}

/**
 * Só conta transações CONFIRMADA, e omite parcelamentos que não têm
 * nenhuma. Isso resolve dois casos de uma vez: a importação grava as linhas
 * como PENDENTE_REVISAO (então o parcelamento não aparece antes de o lote
 * ser confirmado), e um `Installment` que ficou órfão — porque o lote nunca
 * foi confirmado ou a linha foi excluída na revisão — some da tela em vez de
 * virar uma entrada fantasma com "restam 5 parcelas".
 */
export async function listInstallments(userId: string): Promise<InstallmentRow[]> {
  const items = await prisma.installment.findMany({
    where: { userId },
    include: {
      transactions: { where: { status: 'CONFIRMADA' }, select: { id: true } },
    },
    orderBy: { criadoEm: 'desc' },
  })

  return items
    .filter((item) => item.transactions.length > 0)
    .map((item) => ({
      id: item.id,
      creditCardId: item.creditCardId,
      description: item.descricao,
      totalCount: item.numeroParcelas,
      installmentAmount: Math.round(item.valorTotal / item.numeroParcelas),
      seenCount: item.transactions.length,
    }))
}

/**
 * A chave é (cartão, descrição limpa, total de parcelas): duas parcelas da
 * mesma compra chegam em faturas de meses diferentes, em importações
 * separadas, então o agrupamento precisa sobreviver a isso e não pode
 * acontecer só dentro de um arquivo.
 *
 * Risco aceito e registrado na spec (decisão 5): duas compras distintas na
 * mesma loja, com o mesmo número de parcelas, em meses diferentes, seriam
 * fundidas — o contador de parcelas ficaria errado. É raro e o estrago é
 * pequeno.
 */
export async function findOrCreateInstallment(
  input: FindOrCreateInstallmentInput,
): Promise<string> {
  const existing = await prisma.installment.findFirst({
    where: {
      userId: input.userId,
      creditCardId: input.creditCardId,
      descricao: input.description,
      numeroParcelas: input.totalCount,
    },
  })
  if (existing) return existing.id

  // Recua `currentNumber - 1` meses: a parcela 3 vista em julho significa
  // que a compra foi em maio. `dayInMonth` limita ao último dia real do mês
  // de destino, senão 31 de março recuando um mês viraria 3 de março.
  const date = input.transactionDate
  const firstDate = dayInMonth(
    date.getUTCFullYear(),
    date.getUTCMonth() - (input.currentNumber - 1),
    date.getUTCDate(),
  )

  const created = await prisma.installment.create({
    data: {
      userId: input.userId,
      creditCardId: input.creditCardId,
      descricao: input.description,
      // Estimativa: a fatura só informa o valor de uma parcela. O erro de
      // centavos é inofensivo porque valorTotal só alimenta exibição.
      valorTotal: input.installmentAmount * input.totalCount,
      numeroParcelas: input.totalCount,
      primeiraData: firstDate,
    },
  })

  return created.id
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- db/installments`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/db/installments.ts lib/db/installments.test.ts
git commit -m "feat: adiciona consultas e agrupamento de parcelamentos"
```

---

## Task 7: Detectar parcelamento na importação de fatura

**Files:**
- Modify: `lib/db/imports.ts` (`LinhaParaGravar` ganha `installmentId`)
- Modify: `app/api/importacoes/upload/route.ts`
- Test: `lib/db/imports.test.ts` (adicionar um teste)

**Interfaces:**
- Consumes: `parseInstallmentLabel` de `@/lib/import/parcelamento`; `findOrCreateInstallment` de `@/lib/db/installments`
- Produces: `LinhaParaGravar` passa a aceitar `installmentId?: string | null`

- [ ] **Step 1: Adicionar `installmentId` a `LinhaParaGravar`**

Em `lib/db/imports.ts`, trocar a definição do tipo:

```ts
export type LinhaParaGravar = LinhaImportada & {
  categoryId: string | null
  /** Preenchido só quando a linha é parcela de uma compra parcelada. */
  installmentId?: string | null
}
```

E, no `createMany` dentro de `createImportComLinhas`, incluir o campo no objeto gravado — adicionar esta linha junto das outras:

```ts
          installmentId: linha.installmentId ?? null,
```

- [ ] **Step 2: Escrever o teste que falha**

Adicionar a `lib/db/imports.test.ts`, dentro do `describe` existente:

```ts
  it('grava o installmentId quando a linha faz parte de um parcelamento', async () => {
    const card = await prisma.creditCard.create({
      data: {
        userId: userA,
        accountId: contaA,
        nome: 'Cartão do teste de parcela',
        limite: 100_000,
        diaFechamento: 20,
        diaVencimento: 27,
      },
    })
    const installment = await prisma.installment.create({
      data: {
        userId: userA,
        creditCardId: card.id,
        descricao: 'Compra parcelada',
        valorTotal: 30_000,
        numeroParcelas: 3,
        primeiraData: new Date('2026-07-01T00:00:00Z'),
      },
    })

    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'fatura.csv',
      formato: 'csv',
      destino: { creditCardId: card.id },
      totalLinhas: 1,
      linhas: [
        {
          data: new Date('2026-07-10T00:00:00Z'),
          valor: 10_000,
          descricao: 'Compra parcelada',
          tipo: 'DESPESA',
          categoryId: null,
          installmentId: installment.id,
        },
      ],
    })

    const record = await getImportComLinhas(importId, userA)
    expect(record!.transactions[0].installmentId).toBe(installment.id)
  })
```

- [ ] **Step 3: Rodar o teste para confirmar que falha**

Run: `npm test -- db/imports`
Expected: FAIL — `installmentId` vem `null` porque o `createMany` ainda não grava o campo (ou erro de tipo, se o Step 1 ainda não foi aplicado).

- [ ] **Step 4: Rodar o teste de novo, já com o Step 1 aplicado**

Run: `npm test -- db/imports`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Modificar `app/api/importacoes/upload/route.ts`**

Adicionar os imports no topo do arquivo:

```ts
import { parseInstallmentLabel } from '@/lib/import/parcelamento'
import { findOrCreateInstallment } from '@/lib/db/installments'
```

Depois, substituir o bloco que monta `linhas` (o `novas.map(...)` que hoje só resolve `categoryId`) por este:

```ts
  // A detecção de parcelamento só roda em fatura: "Parcela 2/5" num extrato
  // de conta é coincidência textual, e um Installment precisa de um
  // creditCardId, que a importação de extrato não tem.
  const linhas = await Promise.all(
    novas.map(async (linha) => {
      const categoryId = matchRuleDoTipo(linha.descricao, linha.tipo, regrasComTipo)

      const installmentLabel =
        tipoImportacao === 'fatura' && destino.creditCardId
          ? parseInstallmentLabel(linha.descricao)
          : null

      if (!installmentLabel || !destino.creditCardId) {
        return { ...linha, categoryId }
      }

      const installmentId = await findOrCreateInstallment({
        userId,
        creditCardId: destino.creditCardId,
        description: installmentLabel.cleanDescription,
        totalCount: installmentLabel.total,
        installmentAmount: linha.valor,
        currentNumber: installmentLabel.current,
        transactionDate: linha.data,
      })

      // A descrição gravada perde o sufixo " - Parcela N/M": ele já está
      // representado pelo vínculo com o Installment, e repeti-lo em cada
      // transação polui a lista de Transações.
      return { ...linha, descricao: installmentLabel.cleanDescription, categoryId, installmentId }
    }),
  )
```

- [ ] **Step 6: Verificar tipos e rodar a suíte**

Run: `npm run typecheck && npm test`
Expected: sem erros de tipo; todos os testes passando.

- [ ] **Step 7: Commit**

```bash
git add lib/db/imports.ts lib/db/imports.test.ts app/api/importacoes/upload/route.ts
git commit -m "feat: detecta compras parceladas na importação de fatura"
```

---

## Task 8: Resumo geral e card de cartão

**Files:**
- Create: `app/(app)/cartoes/CardsSummary.tsx`, `app/(app)/cartoes/CreditCardItem.tsx`
- Test: `app/(app)/cartoes/CreditCardItem.test.tsx`

**Interfaces:**
- Consumes: `CardsOverview`, `CardSummary` de `@/lib/finance/creditCards`; `CreditCardRow` de `@/lib/db/creditCards`; `daysUntil` de `@/lib/finance/invoice`; `formatMoney`, `Currency` de `@/lib/finance/money`; `Card`, `CardTitle` de `@/components/ui/Card`
- Produces:
  - `<CardsSummary overview currency />`
  - `<CreditCardItem card summary currency today />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/cartoes/CreditCardItem.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CreditCardItem } from './CreditCardItem'
import { CardsSummary } from './CardsSummary'
import { computeCardSummary } from '@/lib/finance/creditCards'
import type { CreditCardRow } from '@/lib/db/creditCards'

const TODAY = new Date('2026-07-10T00:00:00Z')

function cardRow(overrides: Partial<CreditCardRow> = {}): CreditCardRow {
  return {
    id: overrides.id ?? 'card-1',
    name: overrides.name ?? 'Cartão Nubank',
    brand: overrides.brand !== undefined ? overrides.brand : 'Mastercard',
    accountId: overrides.accountId ?? 'acc-1',
    accountName: overrides.accountName ?? 'Conta corrente',
    limit: overrides.limit ?? 100_000,
    closingDay: overrides.closingDay ?? 20,
    dueDay: overrides.dueDay ?? 27,
  }
}

function summaryFor(row: CreditCardRow, amount: number) {
  return computeCardSummary(
    { id: row.id, name: row.name, limit: row.limit, closingDay: row.closingDay, dueDay: row.dueDay },
    amount === 0
      ? []
      : [{ creditCardId: row.id, date: new Date('2026-07-05T00:00:00Z'), amount, kind: 'DESPESA' as const }],
    TODAY,
  )
}

describe('CreditCardItem', () => {
  it('mostra nome do cartão, conta vinculada e valor da fatura', () => {
    const row = cardRow()
    render(<CreditCardItem card={row} summary={summaryFor(row, 25_000)} currency="BRL" today={TODAY} />)

    expect(screen.getByText('Cartão Nubank')).toBeInTheDocument()
    expect(screen.getByText(/Conta corrente/)).toBeInTheDocument()
    expect(screen.getByText('R$ 250,00')).toBeInTheDocument()
  })

  it('mostra o percentual de uso e o disponível', () => {
    const row = cardRow({ limit: 100_000 })
    render(<CreditCardItem card={row} summary={summaryFor(row, 25_000)} currency="BRL" today={TODAY} />)

    expect(screen.getByText(/25% do limite/)).toBeInTheDocument()
    expect(screen.getByText(/R\$ 750,00/)).toBeInTheDocument()
  })

  it('mostra a tag de atenção quando o uso passa do limiar', () => {
    const row = cardRow({ limit: 100_000 })
    render(<CreditCardItem card={row} summary={summaryFor(row, 85_000)} currency="BRL" today={TODAY} />)

    expect(screen.getByText('atenção')).toBeInTheDocument()
  })

  it('não mostra a tag de atenção com uso baixo', () => {
    const row = cardRow({ limit: 100_000 })
    render(<CreditCardItem card={row} summary={summaryFor(row, 10_000)} currency="BRL" today={TODAY} />)

    expect(screen.queryByText('atenção')).not.toBeInTheDocument()
  })

  it('mostra em quantos dias vence', () => {
    const row = cardRow({ closingDay: 20, dueDay: 27 })
    render(<CreditCardItem card={row} summary={summaryFor(row, 0)} currency="BRL" today={TODAY} />)

    // Hoje é 10/jul e vence 27/jul: faltam 17 dias.
    expect(screen.getByText(/17 dias/)).toBeInTheDocument()
  })

  it('não estoura a barra quando o uso passa de 100%', () => {
    const row = cardRow({ limit: 10_000 })
    const { container } = render(
      <CreditCardItem card={row} summary={summaryFor(row, 30_000)} currency="BRL" today={TODAY} />,
    )

    const bar = container.querySelector('[data-testid="limit-bar"]') as HTMLElement
    expect(bar.style.width).toBe('100%')
  })
})

describe('CardsSummary', () => {
  it('mostra os quatro indicadores', () => {
    render(
      <CardsSummary
        overview={{
          totalInvoices: 80_000,
          totalAvailable: 220_000,
          totalCommitted: 45_000,
          nextDue: { cardId: 'card-1', dueOn: new Date('2026-07-27T00:00:00Z') },
        }}
        nextDueCardName="Cartão Nubank"
        currency="BRL"
        today={TODAY}
      />,
    )

    expect(screen.getByText('Total das faturas')).toBeInTheDocument()
    expect(screen.getByText('Limite disponível total')).toBeInTheDocument()
    expect(screen.getByText('Próximo vencimento')).toBeInTheDocument()
    expect(screen.getByText('Comprometido em parcelas')).toBeInTheDocument()
    expect(screen.getByText('R$ 800,00')).toBeInTheDocument()
  })

  it('mostra travessão quando não há vencimento', () => {
    render(
      <CardsSummary
        overview={{ totalInvoices: 0, totalAvailable: 0, totalCommitted: 0, nextDue: null }}
        nextDueCardName={null}
        currency="BRL"
        today={TODAY}
      />,
    )

    expect(screen.getByText('—')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- CreditCardItem`
Expected: FAIL — "Failed to resolve import './CreditCardItem'"

- [ ] **Step 3: Implementar `app/(app)/cartoes/CardsSummary.tsx`**

```tsx
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { daysUntil } from '@/lib/finance/invoice'
import type { CardsOverview } from '@/lib/finance/creditCards'

/**
 * Não reaproveita o SummaryCard do Dashboard: aquele tem detalhamento por
 * instituição e um card grande. Aqui são quatro indicadores simples, mais
 * próximos do PeriodSummary do Relatórios.
 */
export function CardsSummary({
  overview,
  nextDueCardName,
  currency,
  today,
}: {
  overview: CardsOverview
  nextDueCardName: string | null
  currency: Currency
  today: Date
}) {
  const daysLeft = overview.nextDue ? daysUntil(overview.nextDue.dueOn, today) : null

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4.5">
      <Metric label="Total das faturas" value={formatMoney(overview.totalInvoices, currency)} />
      <Metric
        label="Limite disponível total"
        value={formatMoney(overview.totalAvailable, currency)}
        highlight="text-success"
      />
      <Metric
        label="Próximo vencimento"
        value={daysLeft === null ? '—' : `em ${daysLeft} dias`}
        caption={
          overview.nextDue && nextDueCardName
            ? `${nextDueCardName} · vence ${formatDay(overview.nextDue.dueOn)}`
            : undefined
        }
      />
      <Metric
        label="Comprometido em parcelas"
        value={formatMoney(overview.totalCommitted, currency)}
      />
    </div>
  )
}

function formatDay(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(date)
}

function Metric({
  label,
  value,
  caption,
  highlight,
}: {
  label: string
  value: string
  caption?: string
  highlight?: string
}) {
  return (
    <Card>
      <div className="text-[12.5px] font-medium text-ink-soft">{label}</div>
      <div
        className={`mt-2 text-[22px] font-bold tracking-[-0.01em] tabular-nums ${highlight ?? 'text-ink-strong'}`}
      >
        {value}
      </div>
      {caption && <div className="mt-1.5 text-[12px] text-ink-soft">{caption}</div>}
    </Card>
  )
}
```

- [ ] **Step 4: Implementar `app/(app)/cartoes/CreditCardItem.tsx`**

```tsx
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { daysUntil } from '@/lib/finance/invoice'
import type { CardSummary } from '@/lib/finance/creditCards'
import type { CreditCardRow } from '@/lib/db/creditCards'

export function CreditCardItem({
  card,
  summary,
  currency,
  today,
}: {
  card: CreditCardRow
  summary: CardSummary
  currency: Currency
  today: Date
}) {
  // A barra é limitada a 100% para não vazar do container, mas o texto ao
  // lado mostra o percentual real — estourar o limite é informação, não
  // algo a esconder.
  const barWidth = Math.min(100, summary.usagePct)
  const daysLeft = daysUntil(summary.cycle.dueOn, today)

  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold tracking-[-0.005em] text-ink-strong">
            {card.name}
          </div>
          <div className="mt-0.25 truncate text-[11px] text-ink-soft">
            Vinculado à conta {card.accountName}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-field px-2.25 py-0.5 text-[11px] font-semibold text-ink-soft">
          vence em {daysLeft} dias
        </span>
      </div>

      <div className="mt-4 text-[24px] font-bold tracking-[-0.01em] text-ink-strong tabular-nums">
        {formatMoney(summary.invoiceTotal, currency)}
      </div>

      <div className="mt-3.5 h-2 rounded-sm bg-field">
        <div
          data-testid="limit-bar"
          className="h-full rounded-sm bg-accent transition-[width]"
          style={{ width: `${barWidth}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-soft">
        <span>
          {summary.usagePct}% do limite · Disponível {formatMoney(summary.available, currency)} de{' '}
          {formatMoney(card.limit, currency)}
        </span>
        {summary.needsAttention && (
          <span className="rounded-full bg-field px-1.75 py-0.25 text-[10.5px] font-semibold text-warning">
            atenção
          </span>
        )}
      </div>

      <div className="mt-4 border-t border-line pt-3.5 text-[12px] text-ink-soft">
        Fecha {formatDay(summary.cycle.closesOn)}
      </div>
    </Card>
  )
}

function formatDay(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(date)
}
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- CreditCardItem`
Expected: PASS — todos os testes passando.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/cartoes/CardsSummary.tsx" "app/(app)/cartoes/CreditCardItem.tsx" "app/(app)/cartoes/CreditCardItem.test.tsx"
git commit -m "feat: adiciona resumo geral e card de cartão"
```

---

## Task 9: Parcelas futuras e painel desabilitado

**Files:**
- Create: `app/(app)/cartoes/UpcomingInstallments.tsx`, `app/(app)/cartoes/EchoInsightsPanel.tsx`
- Test: `app/(app)/cartoes/UpcomingInstallments.test.tsx`

**Interfaces:**
- Consumes: `UpcomingInstallment` de `@/lib/finance/installments`; `formatMoney`, `Currency` de `@/lib/finance/money`; `Card`, `CardTitle` de `@/components/ui/Card`
- Produces:
  - `<UpcomingInstallments items cardNames currency />`
  - `<EchoInsightsPanel />` — sem props, sempre desabilitado

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/cartoes/UpcomingInstallments.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { UpcomingInstallments } from './UpcomingInstallments'
import { EchoInsightsPanel } from './EchoInsightsPanel'
import type { UpcomingInstallment } from '@/lib/finance/installments'

function row(overrides: Partial<UpcomingInstallment> = {}): UpcomingInstallment {
  return {
    id: overrides.id ?? 'inst-1',
    description: overrides.description ?? 'Shopee Webcontinental',
    creditCardId: overrides.creditCardId ?? 'card-1',
    nextNumber: overrides.nextNumber ?? 3,
    totalCount: overrides.totalCount ?? 5,
    remainingCount: overrides.remainingCount ?? 3,
    remainingAmount: overrides.remainingAmount ?? 30_000,
    installmentAmount: overrides.installmentAmount ?? 10_000,
  }
}

const NAMES = { 'card-1': 'Cartão Nubank' }

describe('UpcomingInstallments', () => {
  it('mostra o estado vazio sem parcelamentos', () => {
    render(<UpcomingInstallments items={[]} cardNames={{}} currency="BRL" />)
    expect(screen.getByText('Nenhuma compra parcelada')).toBeInTheDocument()
  })

  it('mostra descrição, cartão, progresso e valor da parcela', () => {
    render(<UpcomingInstallments items={[row()]} cardNames={NAMES} currency="BRL" />)

    expect(screen.getByText('Shopee Webcontinental')).toBeInTheDocument()
    expect(screen.getByText(/Cartão Nubank/)).toBeInTheDocument()
    expect(screen.getByText(/parcela 3\/5/)).toBeInTheDocument()
    expect(screen.getByText('R$ 100,00')).toBeInTheDocument()
  })

  it('mostra quanto ainda falta', () => {
    render(<UpcomingInstallments items={[row({ remainingAmount: 30_000 })]} cardNames={NAMES} currency="BRL" />)
    expect(screen.getByText(/restam R\$ 300,00/)).toBeInTheDocument()
  })

  it('cai para um rótulo genérico quando o cartão não é conhecido', () => {
    render(<UpcomingInstallments items={[row({ creditCardId: 'sumiu' })]} cardNames={{}} currency="BRL" />)
    expect(screen.getByText(/Cartão/)).toBeInTheDocument()
  })
})

describe('EchoInsightsPanel', () => {
  it('renderiza desabilitado, com aviso de em breve', () => {
    render(<EchoInsightsPanel />)

    expect(screen.getByText('Echo')).toBeInTheDocument()
    expect(screen.getByText(/em breve/)).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Echo' })).toHaveAttribute('aria-disabled', 'true')
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- UpcomingInstallments`
Expected: FAIL — "Failed to resolve import './UpcomingInstallments'"

- [ ] **Step 3: Implementar `app/(app)/cartoes/UpcomingInstallments.tsx`**

```tsx
import { Card, CardTitle } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { UpcomingInstallment } from '@/lib/finance/installments'

export function UpcomingInstallments({
  items,
  cardNames,
  currency,
}: {
  items: UpcomingInstallment[]
  cardNames: Record<string, string>
  currency: Currency
}) {
  return (
    <Card>
      <CardTitle>Parcelas futuras</CardTitle>

      {items.length === 0 ? (
        <div className="mt-6 text-center text-[13px] text-ink-soft">Nenhuma compra parcelada</div>
      ) : (
        <div className="mt-3.5 flex flex-col">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2.75 border-b border-line py-2.5 last:border-b-0"
            >
              <span className="size-2 shrink-0 rounded-full bg-accent" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-ink">{item.description}</div>
                <div className="mt-0.25 text-[11.5px] text-ink-soft">
                  {`${cardNames[item.creditCardId] ?? 'Cartão'} · parcela ${item.nextNumber}/${item.totalCount} · restam ${formatMoney(item.remainingAmount, currency)}`}
                </div>
              </div>
              <div className="text-[13px] font-semibold text-ink tabular-nums">
                {formatMoney(item.installmentAmount, currency)}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
```

- [ ] **Step 4: Implementar `app/(app)/cartoes/EchoInsightsPanel.tsx`**

```tsx
import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Placeholder desabilitado: os insights são do Sub-projeto 6. Mesmo padrão
 * do EchoPanel do Dashboard — mantém o layout do design fiel desde já e
 * sinaliza que o espaço tem dono.
 */
export function EchoInsightsPanel() {
  return (
    <Card className="opacity-60">
      <div
        role="group"
        aria-label="Echo"
        aria-disabled="true"
        className="flex items-center justify-between gap-2"
      >
        <CardTitle>Echo</CardTitle>
        <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold text-ink-faint">
          em breve
        </span>
      </div>

      <div className="mt-3 text-[13px] text-ink-soft">
        Seu copiloto vai comentar o uso dos seus cartões por aqui.
      </div>
    </Card>
  )
}
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- UpcomingInstallments`
Expected: PASS — todos os testes passando.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/cartoes/UpcomingInstallments.tsx" "app/(app)/cartoes/EchoInsightsPanel.tsx" "app/(app)/cartoes/UpcomingInstallments.test.tsx"
git commit -m "feat: adiciona parcelas futuras e painel Echo desabilitado"
```

---

## Task 10: Server Action e modal de novo cartão

**Files:**
- Create: `app/(app)/cartoes/actions.ts`, `app/(app)/cartoes/NewCardModal.tsx`
- Test: `app/(app)/cartoes/NewCardModal.test.tsx`

**Interfaces:**
- Consumes: `createCreditCard` de `@/lib/db/creditCards`; `parseMoney` de `@/lib/finance/money`; `ContaComCartoes` de `@/lib/db/accounts`
- Produces:
  - `type ActionResult = { ok: true } | { ok: false; error: string }`
  - `addCreditCard(data: NewCardData): Promise<ActionResult>`
  - `<NewCardModal open onClose accounts currency />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/cartoes/NewCardModal.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { NewCardModal } from './NewCardModal'
import { addCreditCard } from './actions'

vi.mock('./actions', () => ({ addCreditCard: vi.fn().mockResolvedValue({ ok: true }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

function account(overrides: Partial<ContaComCartoes> = {}): ContaComCartoes {
  return {
    id: 'acc-1',
    userId: 'u1',
    nome: 'Conta corrente',
    instituicao: 'Nubank',
    tipo: 'CORRENTE',
    moeda: 'BRL',
    saldoAtual: 100_000,
    arquivada: false,
    criadoEm: new Date(),
    creditCards: [],
    ...overrides,
  } as ContaComCartoes
}

function renderModal(props: Partial<ComponentProps<typeof NewCardModal>> = {}) {
  return render(
    <NewCardModal
      open
      onClose={() => {}}
      accounts={[account()]}
      currency="BRL"
      {...props}
    />,
  )
}

beforeEach(() => {
  vi.mocked(addCreditCard).mockClear()
  vi.mocked(addCreditCard).mockResolvedValue({ ok: true })
})

describe('NewCardModal', () => {
  it('não renderiza nada quando fechado', () => {
    renderModal({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('exige um nome', async () => {
    renderModal()

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    expect(await screen.findByText('Informe um nome para o cartão.')).toBeInTheDocument()
    expect(addCreditCard).not.toHaveBeenCalled()
  })

  it('exige um limite maior que zero', async () => {
    renderModal()

    fireEvent.change(screen.getByPlaceholderText('Ex: Cartão Nubank'), {
      target: { value: 'Meu cartão' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    expect(await screen.findByText('Informe um limite maior que zero.')).toBeInTheDocument()
    expect(addCreditCard).not.toHaveBeenCalled()
  })

  it('envia os dados preenchidos', async () => {
    renderModal()

    fireEvent.change(screen.getByPlaceholderText('Ex: Cartão Nubank'), {
      target: { value: 'Meu cartão' },
    })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '5000,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() => expect(addCreditCard).toHaveBeenCalledTimes(1))

    expect(vi.mocked(addCreditCard).mock.calls[0][0]).toMatchObject({
      name: 'Meu cartão',
      limit: '5000,00',
      accountId: 'acc-1',
    })
  })

  it('mostra o erro devolvido pela ação', async () => {
    vi.mocked(addCreditCard).mockResolvedValue({ ok: false, error: 'Conta não encontrada.' })
    renderModal()

    fireEvent.change(screen.getByPlaceholderText('Ex: Cartão Nubank'), {
      target: { value: 'Meu cartão' },
    })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '100,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    expect(await screen.findByText('Conta não encontrada.')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- NewCardModal`
Expected: FAIL — "Failed to resolve import './NewCardModal'"

- [ ] **Step 3: Implementar `app/(app)/cartoes/actions.ts`**

```ts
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
```

- [ ] **Step 4: Implementar `app/(app)/cartoes/NewCardModal.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import type { Currency } from '@/lib/finance/money'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { addCreditCard } from './actions'

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

/**
 * O design tem o botão "+ Adicionar cartão" mas não desenha o formulário —
 * este modal segue a linguagem visual dos modais já implementados (Nova
 * transação, Categorias e regras) em vez de inventar padrão novo.
 */
export function NewCardModal({
  open,
  onClose,
  accounts,
  currency,
}: {
  open: boolean
  onClose: () => void
  accounts: ContaComCartoes[]
  currency: Currency
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '')
  const [limit, setLimit] = useState('')
  const [closingDay, setClosingDay] = useState(20)
  const [dueDay, setDueDay] = useState(27)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!open) return null

  async function onSubmit() {
    setError(null)
    setSubmitting(true)
    try {
      const result = await addCreditCard({
        name,
        brand,
        accountId,
        limit,
        closingDay,
        dueDay,
        currency,
      })

      if (!result.ok) {
        setError(result.error)
        return
      }

      router.refresh()
      onClose()
    } catch {
      setError('Não foi possível adicionar agora. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Adicionar cartão"
        className="flex w-full max-w-120 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="text-base font-semibold text-ink-strong">Adicionar cartão</div>

        <Input
          label="Nome"
          placeholder="Ex: Cartão Nubank"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Input
          label="Bandeira (opcional)"
          placeholder="Ex: Mastercard"
          value={brand}
          onChange={(event) => setBrand(event.target.value)}
        />

        <label className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-medium text-ink-soft">Conta vinculada</span>
          <select
            aria-label="Conta vinculada"
            className="rounded-control border border-line bg-field px-3 py-2.5 text-[13.5px] text-ink"
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
          >
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.nome}
              </option>
            ))}
          </select>
        </label>

        <Input
          label="Limite"
          placeholder="0,00"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
        />

        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-ink-soft">Dia de fechamento</span>
            <select
              aria-label="Dia de fechamento"
              className="rounded-control border border-line bg-field px-3 py-2.5 text-[13.5px] text-ink"
              value={closingDay}
              onChange={(event) => setClosingDay(Number(event.target.value))}
            >
              {DAYS.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-1 flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-ink-soft">Dia de vencimento</span>
            <select
              aria-label="Dia de vencimento"
              className="rounded-control border border-line bg-field px-3 py-2.5 text-[13.5px] text-ink"
              value={dueDay}
              onChange={(event) => setDueDay(Number(event.target.value))}
            >
              {DAYS.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error && (
          <div role="alert" className="text-[12.5px] text-danger">
            {error}
          </div>
        )}

        <div className="mt-1 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={onSubmit} disabled={submitting}>
            {submitting ? 'Adicionando…' : 'Adicionar'}
          </Button>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- NewCardModal`
Expected: PASS — todos os testes passando.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/cartoes/actions.ts" "app/(app)/cartoes/NewCardModal.tsx" "app/(app)/cartoes/NewCardModal.test.tsx"
git commit -m "feat: adiciona modal e Server Action de novo cartão"
```

---

## Task 11: Montar a página de Cartões

**Files:**
- Modify: `lib/db/reports.ts` (expor `creditCardId`)
- Modify: `app/(app)/cartoes/page.tsx` (substitui `<EmConstrucao />`)
- Create: `app/(app)/cartoes/CardsView.tsx`

**Interfaces:**
- Consumes: tudo das Tasks 1–10; `auth`, `getProfile`, `listAccounts`, `findTransactionsInRange` de `@/lib/db/reports`
- Produces: rota `/cartoes` renderizada; `ReportTransaction` passa a expor `creditCardId: string | null`

- [ ] **Step 1: Expor `creditCardId` em `ReportTransaction`**

`computeCardSummary` separa transações por cartão, mas `ReportTransaction` (Sub-projeto 3) não expõe esse campo — a consulta já o traz do Prisma, só não o repassa. Em `lib/db/reports.ts`, adicionar ao tipo:

```ts
export interface ReportTransaction extends AggregableTransaction {
  id: string
  description: string
  categoryName: string | null
  categoryColor: string | null
  accountName: string | null
  /** Necessário para separar transações por cartão (Sub-projeto 4). */
  creditCardId: string | null
}
```

E incluir o campo no `.map()` de `findTransactionsInRange`, junto dos outros:

```ts
    creditCardId: row.creditCardId,
```

- [ ] **Step 2: Implementar `app/(app)/cartoes/CardsView.tsx`**

O modal precisa de estado, então a casca é Client Component; o resto continua recebendo dados prontos do servidor.

```tsx
'use client'

import { useState } from 'react'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { Button } from '@/components/ui/Button'
import { Card, CardEyebrow } from '@/components/ui/Card'
import type { Currency } from '@/lib/finance/money'
import type { CardSummary, CardsOverview } from '@/lib/finance/creditCards'
import type { UpcomingInstallment } from '@/lib/finance/installments'
import type { CreditCardRow } from '@/lib/db/creditCards'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { CardsSummary } from './CardsSummary'
import { CreditCardItem } from './CreditCardItem'
import { UpcomingInstallments } from './UpcomingInstallments'
import { EchoInsightsPanel } from './EchoInsightsPanel'
import { NewCardModal } from './NewCardModal'

export function CardsView({
  nomeUsuario,
  email,
  currency,
  today,
  cards,
  summaries,
  overview,
  nextDueCardName,
  installments,
  cardNames,
  accounts,
}: {
  nomeUsuario: string
  email: string
  currency: Currency
  today: Date
  cards: CreditCardRow[]
  summaries: Record<string, CardSummary>
  overview: CardsOverview
  nextDueCardName: string | null
  installments: UpcomingInstallment[]
  cardNames: Record<string, string>
  accounts: ContaComCartoes[]
}) {
  const [newCardModalOpen, setNewCardModalOpen] = useState(false)

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Cartões"
        subtitulo="Visão consolidada de todos os seus cartões de crédito"
        nomeUsuario={nomeUsuario}
        email={email}
        acoes={
          <Button variant="secondary" onClick={() => setNewCardModalOpen(true)}>
            + Adicionar cartão
          </Button>
        }
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>Resumo geral</CardEyebrow>
        <CardsSummary
          overview={overview}
          nextDueCardName={nextDueCardName}
          currency={currency}
          today={today}
        />
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Seus cartões</CardEyebrow>
        {cards.length === 0 ? (
          <Card>
            <div className="py-8 text-center">
              <div className="text-[15px] font-semibold text-ink">Nenhum cartão ainda</div>
              <div className="mt-1.5 text-[13px] text-ink-soft">
                Adicione um cartão para acompanhar fatura, limite e parcelas.
              </div>
              <div className="mt-4 flex justify-center">
                <Button onClick={() => setNewCardModalOpen(true)}>Adicionar cartão</Button>
              </div>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-4.5">
            {cards.map((card) => (
              <CreditCardItem
                key={card.id}
                card={card}
                summary={summaries[card.id]}
                currency={currency}
                today={today}
              />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3 pb-2.5">
        <CardEyebrow>Parcelas e insights</CardEyebrow>
        <div className="grid grid-cols-1 gap-4.5 lg:grid-cols-2">
          <UpcomingInstallments items={installments} cardNames={cardNames} currency={currency} />
          <EchoInsightsPanel />
        </div>
      </section>

      <NewCardModal
        open={newCardModalOpen}
        onClose={() => setNewCardModalOpen(false)}
        accounts={accounts}
        currency={currency}
      />
    </div>
  )
}
```

- [ ] **Step 3: Implementar `app/(app)/cartoes/page.tsx`**

```tsx
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { listAccounts } from '@/lib/db/accounts'
import { listCreditCards } from '@/lib/db/creditCards'
import { listInstallments } from '@/lib/db/installments'
import { findTransactionsInRange } from '@/lib/db/reports'
import { todayLocal } from '@/lib/utils/todayLocal'
import { currentInvoiceCycle } from '@/lib/finance/invoice'
import { computeCardSummary, computeCardsOverview, type CardSummary } from '@/lib/finance/creditCards'
import { upcomingInstallments, committedAmount } from '@/lib/finance/installments'
import { CardsView } from './CardsView'

export default async function CartoesPage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = todayLocal()

  const [cards, installmentRows, accounts, profile] = await Promise.all([
    listCreditCards(userId),
    listInstallments(userId),
    listAccounts(userId),
    getProfile(userId),
  ])

  // Uma consulta só cobre todas as janelas: a mais antiga entre os ciclos
  // abertos até hoje. Consultar por cartão iria ao banco N vezes.
  const cycles = cards.map((card) =>
    currentInvoiceCycle(
      { id: card.id, name: card.name, limit: card.limit, closingDay: card.closingDay, dueDay: card.dueDay },
      today,
    ),
  )
  const earliest = cycles.reduce<Date | null>(
    (min, cycle) => (min === null || cycle.from < min ? cycle.from : min),
    null,
  )
  const latest = cycles.reduce<Date | null>(
    (max, cycle) => (max === null || cycle.closesOn > max ? cycle.closesOn : max),
    null,
  )

  const transactions =
    earliest && latest ? await findTransactionsInRange(userId, earliest, latest) : []

  // Só transações de cartão interessam aqui; as de conta corrente vieram na
  // mesma janela mas não compõem fatura nenhuma.
  const cardTransactions = transactions
    .filter((transaction) => transaction.creditCardId !== null)
    .map((transaction) => ({
      creditCardId: transaction.creditCardId!,
      date: transaction.date,
      amount: transaction.amount,
      kind: transaction.kind,
    }))

  const summaries: Record<string, CardSummary> = {}
  for (const card of cards) {
    summaries[card.id] = computeCardSummary(
      { id: card.id, name: card.name, limit: card.limit, closingDay: card.closingDay, dueDay: card.dueDay },
      cardTransactions,
      today,
    )
  }

  const committed = committedAmount(installmentRows)
  const overview = computeCardsOverview(Object.values(summaries), committed)

  const cardNames = Object.fromEntries(cards.map((card) => [card.id, card.name]))

  return (
    <CardsView
      nomeUsuario={profile!.nome}
      email={session.user!.email ?? ''}
      currency={profile!.moedaBase}
      today={today}
      cards={cards}
      summaries={summaries}
      overview={overview}
      nextDueCardName={overview.nextDue ? (cardNames[overview.nextDue.cardId] ?? null) : null}
      installments={upcomingInstallments(installmentRows)}
      cardNames={cardNames}
      accounts={accounts}
    />
  )
}
```

- [ ] **Step 4: Verificar tipos e rodar a suíte**

Run: `npm run typecheck && npm test`
Expected: sem erros de tipo; todos os testes passando. O teste de integração de `lib/db/reports.ts` continua verde — o campo novo é aditivo.

- [ ] **Step 5: Conferir no navegador**

Run: `npm run dev`

Abrir `http://localhost:3000/cartoes`. Conferir com usuário sem cartão (estado vazio + botão), depois adicionar um cartão pelo modal e conferir que ele aparece com fatura zerada.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/cartoes/" lib/db/reports.ts
git commit -m "feat: monta a tela de Cartões com fatura, limite e parcelas"
```

---

## Task 12: E2E de Cartões

**Files:**
- Create: `e2e/cartoes.spec.ts`

**Interfaces:**
- Consumes: a rota `/cartoes` e o fluxo de importação de fatura
- Produces: nada

- [ ] **Step 1: Escrever o teste E2E**

Criar `e2e/cartoes.spec.ts`:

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
  return `teste-cartoes-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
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

async function seedAccount(email: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } })
  await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      instituicao: 'Nubank',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      saldoAtual: 100_000,
    },
  })
}

test.afterAll(async () => {
  await prisma.$disconnect()
})

test('convida a adicionar o primeiro cartão e cria um pelo modal', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)
  await seedAccount(email)

  await page.goto('/cartoes')
  await expect(page.getByText('Nenhum cartão ainda')).toBeVisible()

  await page.getByRole('button', { name: '+ Adicionar cartão' }).click()
  const modal = page.getByRole('dialog', { name: 'Adicionar cartão' })
  await modal.getByPlaceholder('Ex: Cartão Nubank').fill('Cartão Nubank')
  await modal.getByPlaceholder('0,00').fill('5000,00')
  await modal.getByRole('button', { name: 'Adicionar' }).click()

  await expect(page.getByText('Cartão Nubank')).toBeVisible()
  await expect(page.getByText('Nenhum cartão ainda')).toHaveCount(0)
  // Sem transações, a fatura nasce zerada.
  await expect(page.getByText('R$ 0,00').first()).toBeVisible()
})

test('importar fatura com parcelas mostra a compra em Parcelas futuras', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)
  await seedAccount(email)

  await page.goto('/cartoes')
  await page.getByRole('button', { name: '+ Adicionar cartão' }).click()
  const modal = page.getByRole('dialog', { name: 'Adicionar cartão' })
  await modal.getByPlaceholder('Ex: Cartão Nubank').fill('Cartão Nubank')
  await modal.getByPlaceholder('0,00').fill('5000,00')
  await modal.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByText('Cartão Nubank')).toBeVisible()

  // A data usa o mês corrente para a linha cair na fatura aberta.
  const today = new Date()
  const day = (n: number) =>
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), n)).toISOString().slice(0, 10)

  const csv = [
    'date,title,amount',
    `${day(3)},Shopee Webcontinental - Parcela 2/5,"100,00"`,
    `${day(4)},Mercadinho Sao Luiz,"35,00"`,
  ].join('\n')

  await page.goto('/importacoes')
  await page.getByRole('button', { name: 'Cartão Nubank' }).click()
  await page.getByLabel('Arquivo CSV').setInputFiles({
    name: 'fatura.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  await page.getByRole('button', { name: 'Importar' }).click()

  await expect(page).toHaveURL(/\/importacoes\/[^/]+$/)
  // A descrição gravada perde o sufixo do parcelamento.
  await expect(page.getByText('Shopee Webcontinental')).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar importação' }).click()

  await page.goto('/cartoes')
  await expect(page.getByText('Shopee Webcontinental')).toBeVisible()
  await expect(page.getByText(/parcela 3\/5/)).toBeVisible()
})
```

- [ ] **Step 2: Rodar o E2E**

Pré-requisito: banco de teste rodando (`docker compose up -d`).

Run: `npx playwright test e2e/cartoes.spec.ts`
Expected: PASS — 2 testes passando.

Se o seletor do destino da importação não casar ("Cartão Nubank"), inspecionar `app/(app)/importacoes/UploadForm.tsx` para achar o texto real do botão de destino e ajustar o teste (não o componente).

- [ ] **Step 3: Rodar a suíte inteira**

Run: `npm run typecheck && npm test && npx playwright test && npm run lint`
Expected: tudo limpo.

- [ ] **Step 4: Commit**

```bash
git add e2e/cartoes.spec.ts
git commit -m "test: adiciona E2E de Cartões e faturas"
```

---

## Verificação final

- [ ] `npm run typecheck` — sem erros
- [ ] `npm test` — todos os testes passando
- [ ] `npx playwright test` — todos os E2E passando
- [ ] `npm run lint` — sem erros
- [ ] `npm run build` — build de produção conclui
- [ ] Abrir `/cartoes` sem nenhum cartão e conferir o convite; adicionar um cartão e conferir a fatura zerada
- [ ] Importar uma fatura real do Nubank e conferir que as parcelas aparecem em "Parcelas futuras"
- [ ] Conferir a tela em tema claro e escuro
