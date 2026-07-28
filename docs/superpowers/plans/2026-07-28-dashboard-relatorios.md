# Dashboard e relatórios (Sub-projeto 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar `/dashboard` e `/relatorios` — hoje ambas `<EmConstrucao />` — nas telas do `Dashboard v2`, com agregações do mês corrente, comparativos com o mês anterior, séries temporais em SVG e exportação CSV.

**Architecture:** Funções puras em `lib/finance/` (não importam React nem Prisma) fazem toda a aritmética. `lib/db/reports.ts` faz uma consulta de janela e traduz os campos em português do schema para tipos de domínio em inglês. `/dashboard` é inteiro Server Component; `/relatorios` tem um Client Component que fatia séries já prontas. Gráficos são SVG escrito à mão, alimentado por funções de geometria puras.

**Tech Stack:** Next.js (App Router), React 19, TypeScript strict, Prisma 7, Vitest + Testing Library, Playwright. Nada novo em relação aos sub-projetos anteriores — nenhuma dependência é adicionada.

## Global Constraints

- **Nenhuma mudança de schema Prisma.** Este sub-projeto só lê.
- **Idioma:** português apenas no que o usuário lê (texto de interface, rótulos, rotas, cabeçalho do CSV). Funções, tipos, variáveis, parâmetros e nomes de arquivo em inglês. Comentários seguem em português, como no resto do projeto.
- Valores monetários são inteiros em centavos (`Int`), nunca ponto flutuante.
- `Transaction.valor` é sempre positivo; o sinal vem de `tipo`.
- Só transações `status: 'CONFIRMADA'` entram em qualquer agregação.
- Toda fronteira de mês, semana e dia usa **getters UTC** (`getUTCDate`, `getUTCMonth`, `getUTCFullYear`, `Date.UTC`). Nunca getters locais.
- `lib/finance/` não importa React nem Prisma. Declara seus próprios tipos de entrada.
- Componentes nunca chamam Prisma direto. Passam por `lib/db/`.
- TypeScript em modo `strict`. Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- Funções puras são **totais**: nunca lançam. Entrada vazia devolve estrutura zerada.
- Nenhuma dependência nova no `package.json`.

Spec completa em `docs/superpowers/specs/2026-07-28-dashboard-relatorios-design.md`.

---

## Estrutura de arquivos

```
lib/finance/
  period.ts             period.test.ts          fronteiras de data em UTC
  netWorth.ts           netWorth.test.ts        patrimônio e saldo por instituição
  series.ts             series.test.ts          séries mensal, semanal, diária
  categoryStats.ts      categoryStats.test.ts   comparativo e evolução por categoria
  topExpenses.ts        topExpenses.test.ts     ranking de despesas
  charts.ts             charts.test.ts          geometria pura de SVG
  csv.ts                csv.test.ts             serialização para exportação

lib/db/
  reports.ts            reports.test.ts         janela de consulta + tradução PT→EN

components/charts/
  AreaChart.tsx         AreaChart.test.tsx
  BarChart.tsx          BarChart.test.tsx

app/(app)/dashboard/
  page.tsx              SummaryCard.tsx         BudgetCard.tsx      EchoPanel.tsx
  CategoryBreakdown.tsx CashFlow.tsx            RecentTransactions.tsx
  (+ .test.tsx dos componentes com lógica)

app/(app)/relatorios/
  page.tsx              ReportsView.tsx         PeriodSummary.tsx
  ExpenseTrend.tsx      DailySpending.tsx       CategorySpending.tsx
  CategoryEvolution.tsx IncomeVsExpense.tsx     TopExpenses.tsx      ExportCard.tsx

app/api/relatorios/export/
  route.ts

e2e/
  dashboard-relatorios.spec.ts
```

---

## Task 1: Fronteiras de data em UTC

**Files:**
- Create: `lib/finance/period.ts`
- Test: `lib/finance/period.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `startOfMonth(date: Date): Date`
  - `endOfMonth(date: Date): Date`
  - `previousMonth(date: Date): Date`
  - `lastNMonths(reference: Date, n: number): Date[]`
  - `daysInMonth(date: Date): number`
  - `monthLabel(date: Date): string`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/period.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import {
  startOfMonth,
  endOfMonth,
  previousMonth,
  lastNMonths,
  daysInMonth,
  monthLabel,
} from './period'

describe('startOfMonth', () => {
  it('devolve o dia 1 à meia-noite UTC', () => {
    expect(startOfMonth(new Date('2026-07-20T15:30:00Z'))).toEqual(new Date('2026-07-01T00:00:00Z'))
  })

  it('é idempotente sobre um início de mês', () => {
    const inicio = new Date('2026-07-01T00:00:00Z')
    expect(startOfMonth(inicio)).toEqual(inicio)
  })
})

describe('endOfMonth', () => {
  it('devolve o último instante do mês', () => {
    expect(endOfMonth(new Date('2026-07-05T00:00:00Z'))).toEqual(
      new Date('2026-07-31T23:59:59.999Z'),
    )
  })

  it('acerta fevereiro em ano bissexto', () => {
    expect(endOfMonth(new Date('2024-02-10T00:00:00Z'))).toEqual(
      new Date('2024-02-29T23:59:59.999Z'),
    )
  })

  it('acerta fevereiro em ano comum', () => {
    expect(endOfMonth(new Date('2026-02-10T00:00:00Z'))).toEqual(
      new Date('2026-02-28T23:59:59.999Z'),
    )
  })
})

describe('previousMonth', () => {
  it('volta um mês', () => {
    expect(previousMonth(new Date('2026-07-20T00:00:00Z'))).toEqual(
      new Date('2026-06-01T00:00:00Z'),
    )
  })

  it('atravessa a virada de ano', () => {
    expect(previousMonth(new Date('2026-01-15T00:00:00Z'))).toEqual(
      new Date('2025-12-01T00:00:00Z'),
    )
  })
})

describe('lastNMonths', () => {
  it('devolve n meses terminando no mês da referência, em ordem crescente', () => {
    const meses = lastNMonths(new Date('2026-07-20T00:00:00Z'), 3)
    expect(meses).toEqual([
      new Date('2026-05-01T00:00:00Z'),
      new Date('2026-06-01T00:00:00Z'),
      new Date('2026-07-01T00:00:00Z'),
    ])
  })

  it('atravessa a virada de ano', () => {
    const meses = lastNMonths(new Date('2026-02-10T00:00:00Z'), 4)
    expect(meses[0]).toEqual(new Date('2025-11-01T00:00:00Z'))
    expect(meses[3]).toEqual(new Date('2026-02-01T00:00:00Z'))
  })

  it('n = 1 devolve só o mês corrente', () => {
    expect(lastNMonths(new Date('2026-07-20T00:00:00Z'), 1)).toEqual([
      new Date('2026-07-01T00:00:00Z'),
    ])
  })
})

describe('daysInMonth', () => {
  it('conta 31 em julho', () => {
    expect(daysInMonth(new Date('2026-07-10T00:00:00Z'))).toBe(31)
  })

  it('conta 30 em junho', () => {
    expect(daysInMonth(new Date('2026-06-10T00:00:00Z'))).toBe(30)
  })

  it('conta 29 em fevereiro bissexto', () => {
    expect(daysInMonth(new Date('2024-02-10T00:00:00Z'))).toBe(29)
  })
})

describe('monthLabel', () => {
  it('devolve o mês abreviado em pt-BR, sem ponto final', () => {
    expect(monthLabel(new Date('2026-07-01T00:00:00Z'))).toBe('jul')
  })

  it('formata em UTC, não no fuso local', () => {
    // Meia-noite UTC do dia 1 é ainda dia 30 do mês anterior no Brasil.
    // Com getters locais este teste devolveria "jun".
    expect(monthLabel(new Date('2026-07-01T00:00:00Z'))).toBe('jul')
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- period`
Expected: FAIL — "Failed to resolve import './period'"

- [ ] **Step 3: Implementar `lib/finance/period.ts`**

```ts
/**
 * Fronteiras de mês, todas em UTC. Datas de transação são gravadas como
 * meia-noite UTC, e getters locais deslocariam o dia em fusos negativos
 * como o do Brasil — exatamente no primeiro e no último dia do mês, que é
 * onde estas funções são usadas. Concentrar as fronteiras aqui evita que
 * esse bug se espalhe pelos módulos de agregação.
 */

export function startOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
}

/**
 * Dia 0 do mês seguinte é o último dia deste mês. O horário vai ao último
 * milissegundo para servir de limite superior inclusivo num `lte` do Prisma.
 */
export function endOfMonth(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 23, 59, 59, 999),
  )
}

export function previousMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1))
}

/**
 * Ordem crescente (mais antigo primeiro) porque é a ordem em que o gráfico
 * de tendência desenha o eixo x.
 */
export function lastNMonths(reference: Date, n: number): Date[] {
  const first = startOfMonth(reference)
  return Array.from(
    { length: n },
    (_, index) =>
      new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - (n - 1 - index), 1)),
  )
}

export function daysInMonth(date: Date): number {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
}

/**
 * O `month: 'short'` do pt-BR devolve "jul." com ponto; o design mostra
 * "jul". `timeZone: 'UTC'` é obrigatório pela mesma razão dos getters.
 */
export function monthLabel(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
    .format(date)
    .replace('.', '')
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- period`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/period.ts lib/finance/period.test.ts
git commit -m "feat: adiciona fronteiras de mês em UTC para as agregações"
```

---

## Task 2: Patrimônio e saldo disponível

**Files:**
- Create: `lib/finance/netWorth.ts`
- Test: `lib/finance/netWorth.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `type AccountType = 'CORRENTE' | 'POUPANCA' | 'INVESTIMENTO' | 'CARTEIRA'`
  - `interface AccountBalance { name: string; institution: string | null; type: AccountType; balance: number }`
  - `interface NetWorth { total: number; invested: number; savings: number; available: number; byInstitution: { label: string; amount: number }[] }`
  - `computeNetWorth(accounts: AccountBalance[]): NetWorth`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/netWorth.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { computeNetWorth, type AccountBalance } from './netWorth'

function account(overrides: Partial<AccountBalance> = {}): AccountBalance {
  return {
    name: overrides.name ?? 'Conta corrente',
    institution: overrides.institution !== undefined ? overrides.institution : 'Nubank',
    type: overrides.type ?? 'CORRENTE',
    balance: overrides.balance ?? 100_000,
  }
}

describe('computeNetWorth', () => {
  it('devolve tudo zerado para lista vazia', () => {
    expect(computeNetWorth([])).toEqual({
      total: 0,
      invested: 0,
      savings: 0,
      available: 0,
      byInstitution: [],
    })
  })

  it('soma todas as contas no total', () => {
    const resultado = computeNetWorth([
      account({ balance: 100_000, type: 'CORRENTE' }),
      account({ balance: 50_000, type: 'INVESTIMENTO' }),
    ])
    expect(resultado.total).toBe(150_000)
  })

  it('separa investido, reserva e disponível por tipo de conta', () => {
    const resultado = computeNetWorth([
      account({ balance: 100_000, type: 'CORRENTE' }),
      account({ balance: 20_000, type: 'CARTEIRA' }),
      account({ balance: 70_000, type: 'POUPANCA' }),
      account({ balance: 300_000, type: 'INVESTIMENTO' }),
    ])

    expect(resultado.invested).toBe(300_000)
    expect(resultado.savings).toBe(70_000)
    // Disponível é CORRENTE + CARTEIRA; poupança e investimento ficam de fora.
    expect(resultado.available).toBe(120_000)
    expect(resultado.total).toBe(490_000)
  })

  it('agrupa o disponível por instituição', () => {
    const resultado = computeNetWorth([
      account({ institution: 'Nubank', balance: 100_000 }),
      account({ institution: 'Itaú', balance: 40_000 }),
      account({ institution: 'Nubank', balance: 25_000, type: 'CARTEIRA' }),
    ])

    expect(resultado.byInstitution).toEqual([
      { label: 'Nubank', amount: 125_000 },
      { label: 'Itaú', amount: 40_000 },
    ])
  })

  it('não inclui investimento nem poupança no detalhamento por instituição', () => {
    const resultado = computeNetWorth([
      account({ institution: 'Nubank', balance: 100_000, type: 'CORRENTE' }),
      account({ institution: 'XP', balance: 500_000, type: 'INVESTIMENTO' }),
    ])

    expect(resultado.byInstitution).toEqual([{ label: 'Nubank', amount: 100_000 }])
  })

  it('usa o nome da conta quando não há instituição cadastrada', () => {
    const resultado = computeNetWorth([
      account({ institution: null, name: 'Dinheiro na carteira', type: 'CARTEIRA', balance: 5_000 }),
    ])

    expect(resultado.byInstitution).toEqual([{ label: 'Dinheiro na carteira', amount: 5_000 }])
  })

  it('aceita saldo negativo sem tratamento especial', () => {
    const resultado = computeNetWorth([account({ balance: -3_000 })])
    expect(resultado.total).toBe(-3_000)
    expect(resultado.available).toBe(-3_000)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- netWorth`
Expected: FAIL — "Failed to resolve import './netWorth'"

- [ ] **Step 3: Implementar `lib/finance/netWorth.ts`**

```ts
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
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- netWorth`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/netWorth.ts lib/finance/netWorth.test.ts
git commit -m "feat: adiciona cálculo de patrimônio e saldo disponível"
```

---

## Task 3: Séries mensal, semanal e diária

**Files:**
- Create: `lib/finance/series.ts`
- Test: `lib/finance/series.test.ts`

**Interfaces:**
- Consumes: `daysInMonth` de `./period`
- Produces:
  - `type TransactionKind = 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA'`
  - `interface AggregableTransaction { date: Date; amount: number; kind: TransactionKind; categoryId: string | null }`
  - `interface MonthlyPoint { month: Date; expenses: number }`
  - `interface WeeklyPoint { label: string; income: number; expenses: number; net: number }`
  - `interface DailyPoint { day: number; cumulative: number }`
  - `computeMonthlySeries(transactions: AggregableTransaction[], months: Date[]): MonthlyPoint[]`
  - `computeWeeklySeries(transactions: AggregableTransaction[], month: Date): WeeklyPoint[]`
  - `computeDailySeries(current, previous, days): { current: DailyPoint[]; previous: DailyPoint[] }`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/series.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import {
  computeMonthlySeries,
  computeWeeklySeries,
  computeDailySeries,
  type AggregableTransaction,
} from './series'

function tx(overrides: Partial<AggregableTransaction> = {}): AggregableTransaction {
  return {
    date: overrides.date ?? new Date('2026-07-10T00:00:00Z'),
    amount: overrides.amount ?? 10_000,
    kind: overrides.kind ?? 'DESPESA',
    categoryId: overrides.categoryId !== undefined ? overrides.categoryId : 'cat-1',
  }
}

const JULHO = new Date('2026-07-01T00:00:00Z')
const JUNHO = new Date('2026-06-01T00:00:00Z')

describe('computeMonthlySeries', () => {
  it('devolve um ponto por mês pedido, mesmo sem transações', () => {
    const serie = computeMonthlySeries([], [JUNHO, JULHO])
    expect(serie).toEqual([
      { month: JUNHO, expenses: 0 },
      { month: JULHO, expenses: 0 },
    ])
  })

  it('soma despesas no mês certo', () => {
    const serie = computeMonthlySeries(
      [
        tx({ date: new Date('2026-06-15T00:00:00Z'), amount: 5_000 }),
        tx({ date: new Date('2026-07-02T00:00:00Z'), amount: 3_000 }),
        tx({ date: new Date('2026-07-20T00:00:00Z'), amount: 2_000 }),
      ],
      [JUNHO, JULHO],
    )

    expect(serie[0].expenses).toBe(5_000)
    expect(serie[1].expenses).toBe(5_000)
  })

  it('ignora receitas', () => {
    const serie = computeMonthlySeries([tx({ kind: 'RECEITA', amount: 900_000 })], [JULHO])
    expect(serie[0].expenses).toBe(0)
  })

  it('ignora transferências', () => {
    const serie = computeMonthlySeries([tx({ kind: 'TRANSFERENCIA', amount: 900_000 })], [JULHO])
    expect(serie[0].expenses).toBe(0)
  })

  it('põe o dia 1 e o último dia no mês correto', () => {
    const serie = computeMonthlySeries(
      [
        tx({ date: new Date('2026-07-01T00:00:00Z'), amount: 1_000 }),
        tx({ date: new Date('2026-07-31T00:00:00Z'), amount: 2_000 }),
      ],
      [JUNHO, JULHO],
    )

    expect(serie[0].expenses).toBe(0)
    expect(serie[1].expenses).toBe(3_000)
  })
})

describe('computeWeeklySeries', () => {
  it('devolve 5 semanas num mês de 31 dias, zeradas quando não há dados', () => {
    const semanas = computeWeeklySeries([], JULHO)
    expect(semanas).toHaveLength(5)
    expect(semanas.map((s) => s.label)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5'])
    expect(semanas.every((s) => s.income === 0 && s.expenses === 0 && s.net === 0)).toBe(true)
  })

  it('devolve 4 semanas em fevereiro de 28 dias', () => {
    const semanas = computeWeeklySeries([], new Date('2026-02-01T00:00:00Z'))
    expect(semanas).toHaveLength(4)
  })

  it('distribui por faixa de dia do mês', () => {
    const semanas = computeWeeklySeries(
      [
        tx({ date: new Date('2026-07-01T00:00:00Z'), amount: 1_000 }),
        tx({ date: new Date('2026-07-07T00:00:00Z'), amount: 2_000 }),
        tx({ date: new Date('2026-07-08T00:00:00Z'), amount: 4_000 }),
        tx({ date: new Date('2026-07-30T00:00:00Z'), amount: 8_000 }),
      ],
      JULHO,
    )

    expect(semanas[0].expenses).toBe(3_000)
    expect(semanas[1].expenses).toBe(4_000)
    expect(semanas[4].expenses).toBe(8_000)
  })

  it('separa receitas de despesas e calcula o líquido', () => {
    const semanas = computeWeeklySeries(
      [
        tx({ date: new Date('2026-07-03T00:00:00Z'), amount: 10_000, kind: 'RECEITA' }),
        tx({ date: new Date('2026-07-04T00:00:00Z'), amount: 4_000, kind: 'DESPESA' }),
      ],
      JULHO,
    )

    expect(semanas[0]).toEqual({ label: 'S1', income: 10_000, expenses: 4_000, net: 6_000 })
  })

  it('ignora transações de outro mês', () => {
    const semanas = computeWeeklySeries(
      [tx({ date: new Date('2026-06-05T00:00:00Z'), amount: 9_000 })],
      JULHO,
    )
    expect(semanas.every((s) => s.expenses === 0)).toBe(true)
  })
})

describe('computeDailySeries', () => {
  it('devolve um ponto por dia, acumulando', () => {
    const { current } = computeDailySeries(
      [
        tx({ date: new Date('2026-07-01T00:00:00Z'), amount: 1_000 }),
        tx({ date: new Date('2026-07-03T00:00:00Z'), amount: 2_000 }),
      ],
      [],
      5,
    )

    expect(current).toEqual([
      { day: 1, cumulative: 1_000 },
      { day: 2, cumulative: 1_000 },
      { day: 3, cumulative: 3_000 },
      { day: 4, cumulative: 3_000 },
      { day: 5, cumulative: 3_000 },
    ])
  })

  it('nunca decresce, mesmo com receitas no meio', () => {
    const { current } = computeDailySeries(
      [
        tx({ date: new Date('2026-07-01T00:00:00Z'), amount: 1_000, kind: 'DESPESA' }),
        tx({ date: new Date('2026-07-02T00:00:00Z'), amount: 90_000, kind: 'RECEITA' }),
      ],
      [],
      3,
    )

    expect(current.map((p) => p.cumulative)).toEqual([1_000, 1_000, 1_000])
  })

  it('trunca a série de comparação quando o mês anterior é mais longo', () => {
    // Março tem 31 dias; a janela é fevereiro, com 28. O gasto do dia 30 não
    // pode entrar, senão a comparação exageraria a diferença no fim do gráfico.
    const { previous } = computeDailySeries(
      [],
      [
        tx({ date: new Date('2026-03-05T00:00:00Z'), amount: 1_000 }),
        tx({ date: new Date('2026-03-30T00:00:00Z'), amount: 50_000 }),
      ],
      28,
    )

    expect(previous).toHaveLength(28)
    expect(previous[27].cumulative).toBe(1_000)
  })

  it('devolve as duas séries com o mesmo comprimento', () => {
    const { current, previous } = computeDailySeries([], [], 30)
    expect(current).toHaveLength(30)
    expect(previous).toHaveLength(30)
  })

  it('devolve listas vazias quando days é 0', () => {
    const { current, previous } = computeDailySeries([], [], 0)
    expect(current).toEqual([])
    expect(previous).toEqual([])
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- series`
Expected: FAIL — "Failed to resolve import './series'"

- [ ] **Step 3: Implementar `lib/finance/series.ts`**

```ts
import { daysInMonth } from './period'

export type TransactionKind = 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA'

/**
 * Subconjunto mínimo de `Transaction` que as agregações consomem — mesmo
 * padrão de `TransacaoFiltravel` em ./transactions, para manter lib/finance/
 * livre de dependência de Prisma.
 */
export interface AggregableTransaction {
  date: Date
  amount: number
  kind: TransactionKind
  categoryId: string | null
}

export interface MonthlyPoint {
  month: Date
  expenses: number
}

export interface WeeklyPoint {
  label: string
  income: number
  expenses: number
  net: number
}

export interface DailyPoint {
  day: number
  cumulative: number
}

function isSameUtcMonth(a: Date, b: Date): boolean {
  return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth()
}

export function computeMonthlySeries(
  transactions: AggregableTransaction[],
  months: Date[],
): MonthlyPoint[] {
  return months.map((month) => {
    let expenses = 0
    for (const transaction of transactions) {
      if (transaction.kind !== 'DESPESA') continue
      if (!isSameUtcMonth(transaction.date, month)) continue
      expenses += transaction.amount
    }
    return { month, expenses }
  })
}

/**
 * Semanas por faixa de dia do mês (1–7, 8–14, 15–21, 22–28, 29–fim), não
 * semana ISO: é determinístico, não depende do dia da semana em que o mês
 * começa, e casa com os rótulos "S1…S4" do mockup. Meses de 28 dias têm 4
 * faixas; os demais têm 5.
 */
function weekIndex(dayOfMonth: number): number {
  if (dayOfMonth <= 7) return 0
  if (dayOfMonth <= 14) return 1
  if (dayOfMonth <= 21) return 2
  if (dayOfMonth <= 28) return 3
  return 4
}

export function computeWeeklySeries(
  transactions: AggregableTransaction[],
  month: Date,
): WeeklyPoint[] {
  const weekCount = daysInMonth(month) > 28 ? 5 : 4
  const buckets = Array.from({ length: weekCount }, () => ({ income: 0, expenses: 0 }))

  for (const transaction of transactions) {
    if (!isSameUtcMonth(transaction.date, month)) continue

    const index = Math.min(weekIndex(transaction.date.getUTCDate()), weekCount - 1)
    if (transaction.kind === 'RECEITA') buckets[index].income += transaction.amount
    if (transaction.kind === 'DESPESA') buckets[index].expenses += transaction.amount
  }

  return buckets.map((bucket, index) => ({
    label: `S${index + 1}`,
    income: bucket.income,
    expenses: bucket.expenses,
    net: bucket.income - bucket.expenses,
  }))
}

/**
 * Acumulado, não gasto bruto por dia: o gráfico existe para responder
 * "estou gastando mais rápido que mês passado?", e duas séries de valor
 * bruto viram ruído. Ver decisão 4 da spec.
 */
function cumulativeExpensesByDay(
  transactions: AggregableTransaction[],
  days: number,
): DailyPoint[] {
  const perDay = new Array<number>(days + 1).fill(0)

  for (const transaction of transactions) {
    if (transaction.kind !== 'DESPESA') continue

    const day = transaction.date.getUTCDate()
    // Dia fora da janela é descartado — acontece quando o mês anterior é
    // mais longo que o corrente, e comparar 31 dias contra 28 exageraria a
    // diferença no fim do gráfico.
    if (day < 1 || day > days) continue

    perDay[day] += transaction.amount
  }

  const points: DailyPoint[] = []
  let running = 0
  for (let day = 1; day <= days; day++) {
    running += perDay[day]
    points.push({ day, cumulative: running })
  }
  return points
}

export function computeDailySeries(
  current: AggregableTransaction[],
  previous: AggregableTransaction[],
  days: number,
): { current: DailyPoint[]; previous: DailyPoint[] } {
  return {
    current: cumulativeExpensesByDay(current, days),
    previous: cumulativeExpensesByDay(previous, days),
  }
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- series`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/series.ts lib/finance/series.test.ts
git commit -m "feat: adiciona séries mensal, semanal e diária acumulada"
```

---

## Task 4: Comparativo e evolução por categoria

**Files:**
- Create: `lib/finance/categoryStats.ts`
- Test: `lib/finance/categoryStats.test.ts`

**Interfaces:**
- Consumes: `AggregableTransaction` de `./series`
- Produces:
  - `interface CategoryComparison { categoryId; amount; previousAmount; deltaPct: number | null; barPct; previousMarkerPct; needsAttention }`
  - `interface CategoryEvolutionRow { categoryId; previous; current; deltaPct: number | null }`
  - `compareCategories(current, previous): CategoryComparison[]`
  - `computeCategoryEvolution(current, previous): CategoryEvolutionRow[]`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/categoryStats.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { compareCategories, computeCategoryEvolution } from './categoryStats'
import type { AggregableTransaction } from './series'

function tx(overrides: Partial<AggregableTransaction> = {}): AggregableTransaction {
  return {
    date: overrides.date ?? new Date('2026-07-10T00:00:00Z'),
    amount: overrides.amount ?? 10_000,
    kind: overrides.kind ?? 'DESPESA',
    categoryId: overrides.categoryId !== undefined ? overrides.categoryId : 'cat-1',
  }
}

describe('compareCategories', () => {
  it('devolve lista vazia sem transações', () => {
    expect(compareCategories([], [])).toEqual([])
  })

  it('agrupa despesas por categoria e ordena da maior para a menor', () => {
    const linhas = compareCategories(
      [
        tx({ categoryId: 'cat-a', amount: 3_000 }),
        tx({ categoryId: 'cat-b', amount: 9_000 }),
        tx({ categoryId: 'cat-a', amount: 1_000 }),
      ],
      [],
    )

    expect(linhas.map((l) => l.categoryId)).toEqual(['cat-b', 'cat-a'])
    expect(linhas[0].amount).toBe(9_000)
    expect(linhas[1].amount).toBe(4_000)
  })

  it('ignora receitas e transações sem categoria', () => {
    const linhas = compareCategories(
      [
        tx({ kind: 'RECEITA', amount: 90_000 }),
        tx({ categoryId: null, amount: 90_000 }),
        tx({ categoryId: 'cat-a', amount: 1_000 }),
      ],
      [],
    )

    expect(linhas).toHaveLength(1)
    expect(linhas[0].amount).toBe(1_000)
  })

  it('não lista categoria que só existiu no mês anterior', () => {
    // O bloco chama-se "Distribuição por categoria" e distribui o gasto
    // deste mês; categoria zerada agora só poluiria a lista.
    const linhas = compareCategories([], [tx({ categoryId: 'cat-a', amount: 5_000 })])
    expect(linhas).toEqual([])
  })

  it('escala barra e marcador pelo maior valor entre os dois meses', () => {
    const linhas = compareCategories(
      [tx({ categoryId: 'cat-a', amount: 5_000 })],
      [tx({ categoryId: 'cat-a', amount: 10_000 })],
    )

    // A escala comum é 10.000 (o maior dos dois), então a barra atual fica
    // em 50% e o marcador do mês anterior em 100%.
    expect(linhas[0].barPct).toBe(50)
    expect(linhas[0].previousMarkerPct).toBe(100)
  })

  it('calcula a variação percentual contra o mês anterior', () => {
    const linhas = compareCategories(
      [tx({ categoryId: 'cat-a', amount: 15_000 })],
      [tx({ categoryId: 'cat-a', amount: 10_000 })],
    )
    expect(linhas[0].deltaPct).toBe(50)
  })

  it('devolve deltaPct nulo quando o mês anterior foi zero', () => {
    const linhas = compareCategories([tx({ categoryId: 'cat-a', amount: 15_000 })], [])
    expect(linhas[0].deltaPct).toBeNull()
  })

  it('marca atenção quando a despesa cresceu 30% ou mais', () => {
    const linhas = compareCategories(
      [tx({ categoryId: 'cat-a', amount: 13_000 })],
      [tx({ categoryId: 'cat-a', amount: 10_000 })],
    )
    expect(linhas[0].needsAttention).toBe(true)
  })

  it('não marca atenção com crescimento abaixo de 30%', () => {
    const linhas = compareCategories(
      [tx({ categoryId: 'cat-a', amount: 12_900 })],
      [tx({ categoryId: 'cat-a', amount: 10_000 })],
    )
    expect(linhas[0].needsAttention).toBe(false)
  })

  it('não marca atenção em categoria nova, mesmo com valor alto', () => {
    // Sem esta regra toda categoria estreante nasceria em "atenção", e o
    // usuário aprenderia a ignorar o aviso.
    const linhas = compareCategories([tx({ categoryId: 'cat-nova', amount: 900_000 })], [])
    expect(linhas[0].needsAttention).toBe(false)
  })
})

describe('computeCategoryEvolution', () => {
  it('inclui categoria que existe só no mês anterior', () => {
    // Diferente de compareCategories: esta é a tabela "Mês passado / Este
    // mês", onde ter parado de gastar numa categoria é a informação.
    const linhas = computeCategoryEvolution([], [tx({ categoryId: 'cat-a', amount: 5_000 })])

    expect(linhas).toHaveLength(1)
    expect(linhas[0]).toEqual({
      categoryId: 'cat-a',
      previous: 5_000,
      current: 0,
      deltaPct: -100,
    })
  })

  it('inclui categoria que existe só no mês corrente', () => {
    const linhas = computeCategoryEvolution([tx({ categoryId: 'cat-a', amount: 5_000 })], [])
    expect(linhas[0]).toEqual({
      categoryId: 'cat-a',
      previous: 0,
      current: 5_000,
      deltaPct: null,
    })
  })

  it('ordena pelo valor do mês corrente, decrescente', () => {
    const linhas = computeCategoryEvolution(
      [
        tx({ categoryId: 'cat-a', amount: 1_000 }),
        tx({ categoryId: 'cat-b', amount: 8_000 }),
      ],
      [],
    )
    expect(linhas.map((l) => l.categoryId)).toEqual(['cat-b', 'cat-a'])
  })

  it('devolve lista vazia sem transações', () => {
    expect(computeCategoryEvolution([], [])).toEqual([])
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- categoryStats`
Expected: FAIL — "Failed to resolve import './categoryStats'"

- [ ] **Step 3: Implementar `lib/finance/categoryStats.ts`**

```ts
import type { AggregableTransaction } from './series'

export interface CategoryComparison {
  categoryId: string
  amount: number
  previousAmount: number
  deltaPct: number | null
  barPct: number
  previousMarkerPct: number
  needsAttention: boolean
}

export interface CategoryEvolutionRow {
  categoryId: string
  previous: number
  current: number
  deltaPct: number | null
}

/**
 * Limiar da tag "atenção": 30% acima do mês anterior. Número escolhido, não
 * derivado — fica aqui, num lugar só, para ser fácil de ajustar.
 */
const ATTENTION_GROWTH = 1.3

function expensesByCategory(transactions: AggregableTransaction[]): Map<string, number> {
  const totals = new Map<string, number>()

  for (const transaction of transactions) {
    if (transaction.kind !== 'DESPESA') continue
    if (transaction.categoryId === null) continue

    totals.set(
      transaction.categoryId,
      (totals.get(transaction.categoryId) ?? 0) + transaction.amount,
    )
  }

  return totals
}

/**
 * Variação percentual contra zero é indefinida — devolver 0 ou Infinity
 * mentiria. `null` obriga a interface a decidir o que mostrar (o design
 * mostra "—").
 */
function deltaPercent(current: number, previous: number): number | null {
  if (previous === 0) return null
  return Math.round(((current - previous) / previous) * 100)
}

export function compareCategories(
  current: AggregableTransaction[],
  previous: AggregableTransaction[],
): CategoryComparison[] {
  const currentTotals = expensesByCategory(current)
  const previousTotals = expensesByCategory(previous)

  // Escala comum aos dois meses: escalar cada barra pelo total do próprio
  // mês tornaria o marcador do mês anterior incomparável com a barra atual,
  // já que os totais dos dois meses diferem (decisão 5 da spec).
  const scale = Math.max(0, ...currentTotals.values(), ...previousTotals.values())
  const toPct = (value: number) => (scale === 0 ? 0 : Math.round((value / scale) * 100))

  return [...currentTotals]
    .map(([categoryId, amount]) => {
      const previousAmount = previousTotals.get(categoryId) ?? 0
      return {
        categoryId,
        amount,
        previousAmount,
        deltaPct: deltaPercent(amount, previousAmount),
        barPct: toPct(amount),
        previousMarkerPct: toPct(previousAmount),
        // A segunda condição é o que impede categoria estreante de nascer
        // em "atenção".
        needsAttention: previousAmount > 0 && amount >= previousAmount * ATTENTION_GROWTH,
      }
    })
    .sort((a, b) => b.amount - a.amount)
}

/**
 * Diferente de `compareCategories`, inclui categorias ausentes do mês
 * corrente: esta é a tabela "Mês passado / Este mês", onde ter parado de
 * gastar numa categoria é justamente a informação útil.
 */
export function computeCategoryEvolution(
  current: AggregableTransaction[],
  previous: AggregableTransaction[],
): CategoryEvolutionRow[] {
  const currentTotals = expensesByCategory(current)
  const previousTotals = expensesByCategory(previous)
  const categoryIds = new Set([...currentTotals.keys(), ...previousTotals.keys()])

  return [...categoryIds]
    .map((categoryId) => {
      const currentAmount = currentTotals.get(categoryId) ?? 0
      const previousAmount = previousTotals.get(categoryId) ?? 0
      return {
        categoryId,
        previous: previousAmount,
        current: currentAmount,
        deltaPct: deltaPercent(currentAmount, previousAmount),
      }
    })
    .sort((a, b) => b.current - a.current)
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- categoryStats`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/categoryStats.ts lib/finance/categoryStats.test.ts
git commit -m "feat: adiciona comparativo e evolução de gastos por categoria"
```

---

## Task 5: Ranking de despesas e serialização CSV

**Files:**
- Create: `lib/finance/topExpenses.ts`, `lib/finance/csv.ts`
- Test: `lib/finance/topExpenses.test.ts`, `lib/finance/csv.test.ts`

**Interfaces:**
- Consumes: `TransactionKind` de `./series`
- Produces:
  - `topExpenses<T extends { amount: number; kind: TransactionKind }>(transactions: T[], n: number): T[]`
  - `interface ExportableTransaction { date: Date; amount: number; kind: TransactionKind; description: string; categoryName: string | null; accountName: string | null }`
  - `serializeTransactionsCsv(transactions: ExportableTransaction[]): string`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/topExpenses.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { topExpenses } from './topExpenses'
import type { TransactionKind } from './series'

interface Item {
  id: string
  amount: number
  kind: TransactionKind
}

function item(id: string, amount: number, kind: TransactionKind = 'DESPESA'): Item {
  return { id, amount, kind }
}

describe('topExpenses', () => {
  it('devolve lista vazia sem transações', () => {
    expect(topExpenses([], 5)).toEqual([])
  })

  it('ordena da maior despesa para a menor', () => {
    const resultado = topExpenses([item('a', 1_000), item('b', 9_000), item('c', 5_000)], 5)
    expect(resultado.map((i) => i.id)).toEqual(['b', 'c', 'a'])
  })

  it('limita ao número pedido', () => {
    const resultado = topExpenses([item('a', 1_000), item('b', 9_000), item('c', 5_000)], 2)
    expect(resultado.map((i) => i.id)).toEqual(['b', 'c'])
  })

  it('ignora receitas', () => {
    const resultado = topExpenses([item('a', 900_000, 'RECEITA'), item('b', 1_000)], 5)
    expect(resultado.map((i) => i.id)).toEqual(['b'])
  })

  it('não altera o array recebido', () => {
    const original = [item('a', 1_000), item('b', 9_000)]
    topExpenses(original, 5)
    expect(original.map((i) => i.id)).toEqual(['a', 'b'])
  })

  it('preserva os campos extras do item, sem precisar de outro lookup', () => {
    const resultado = topExpenses([{ id: 'a', amount: 1_000, kind: 'DESPESA' as const, desc: 'Uber' }], 5)
    expect(resultado[0].desc).toBe('Uber')
  })
})
```

Criar `lib/finance/csv.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { serializeTransactionsCsv, type ExportableTransaction } from './csv'

const CABECALHO = 'Data,Valor,Descrição,Categoria,Conta'

function tx(overrides: Partial<ExportableTransaction> = {}): ExportableTransaction {
  return {
    date: overrides.date ?? new Date('2026-07-20T00:00:00Z'),
    amount: overrides.amount ?? 3_450,
    kind: overrides.kind ?? 'DESPESA',
    description: overrides.description ?? 'Supermercado',
    categoryName: overrides.categoryName !== undefined ? overrides.categoryName : 'Alimentação',
    accountName: overrides.accountName !== undefined ? overrides.accountName : 'Conta corrente',
  }
}

describe('serializeTransactionsCsv', () => {
  it('devolve só o cabeçalho quando não há transações', () => {
    expect(serializeTransactionsCsv([])).toBe(CABECALHO)
  })

  it('escreve despesa com valor negativo, no formato do extrato', () => {
    const csv = serializeTransactionsCsv([tx()])
    expect(csv).toBe(`${CABECALHO}\n2026-07-20,-34.50,Supermercado,Alimentação,Conta corrente`)
  })

  it('escreve receita com valor positivo', () => {
    const csv = serializeTransactionsCsv([tx({ kind: 'RECEITA', amount: 500_000, description: 'Salário' })])
    expect(csv).toContain('5000.00,Salário')
  })

  it('põe entre aspas a descrição que contém vírgula', () => {
    const csv = serializeTransactionsCsv([tx({ description: 'Loja, filial centro' })])
    expect(csv).toContain('"Loja, filial centro"')
  })

  it('duplica aspas dentro do campo', () => {
    const csv = serializeTransactionsCsv([tx({ description: 'Bar do "Zé"' })])
    expect(csv).toContain('"Bar do ""Zé"""')
  })

  it('deixa vazio o campo de categoria não atribuída', () => {
    const csv = serializeTransactionsCsv([tx({ categoryName: null, accountName: null })])
    expect(csv).toBe('Data,Valor,Descrição,Categoria,Conta\n2026-07-20,-34.50,Supermercado,,')
  })

  it('escreve uma linha por transação', () => {
    const csv = serializeTransactionsCsv([tx(), tx({ description: 'Outra' })])
    expect(csv.split('\n')).toHaveLength(3)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- topExpenses csv`
Expected: FAIL — "Failed to resolve import './topExpenses'"

- [ ] **Step 3: Implementar `lib/finance/topExpenses.ts`**

```ts
import type { TransactionKind } from './series'

/**
 * Genérico, devolvendo os próprios itens recebidos, para a interface manter
 * descrição, conta e categoria sem um segundo lookup por id.
 */
export function topExpenses<T extends { amount: number; kind: TransactionKind }>(
  transactions: T[],
  n: number,
): T[] {
  // `filter` já devolve um array novo, então o `sort` a seguir não mexe no
  // array do chamador.
  return transactions
    .filter((transaction) => transaction.kind === 'DESPESA')
    .sort((a, b) => b.amount - a.amount)
    .slice(0, n)
}
```

- [ ] **Step 4: Implementar `lib/finance/csv.ts`**

```ts
import type { TransactionKind } from './series'

export interface ExportableTransaction {
  date: Date
  amount: number
  kind: TransactionKind
  description: string
  categoryName: string | null
  accountName: string | null
}

/**
 * Cabeçalho em português porque é texto que o usuário lê ao abrir o arquivo
 * numa planilha. As duas primeiras colunas seguem o formato do extrato do
 * Nubank (data ISO, valor com ponto decimal e sinal), então um arquivo
 * exportado daqui volta a entrar pela tela de Importações.
 */
const HEADER = 'Data,Valor,Descrição,Categoria,Conta'

/**
 * Campo com vírgula, aspas ou quebra de linha vai entre aspas, e aspas
 * internas viram aspas duplicadas — a mesma convenção que
 * `dividirCamposCsv` (lib/import/nubankExtrato.ts) sabe ler de volta.
 */
function escapeField(value: string): string {
  if (!/[",\n\r]/.test(value)) return value
  return `"${value.replace(/"/g, '""')}"`
}

export function serializeTransactionsCsv(transactions: ExportableTransaction[]): string {
  const rows = transactions.map((transaction) => {
    // `amount` é sempre positivo no banco; o sinal vem do tipo.
    const signed = transaction.kind === 'RECEITA' ? transaction.amount : -transaction.amount

    return [
      transaction.date.toISOString().slice(0, 10),
      (signed / 100).toFixed(2),
      escapeField(transaction.description),
      escapeField(transaction.categoryName ?? ''),
      escapeField(transaction.accountName ?? ''),
    ].join(',')
  })

  return [HEADER, ...rows].join('\n')
}
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- topExpenses csv`
Expected: PASS — todos os testes passando.

- [ ] **Step 6: Commit**

```bash
git add lib/finance/topExpenses.ts lib/finance/topExpenses.test.ts lib/finance/csv.ts lib/finance/csv.test.ts
git commit -m "feat: adiciona ranking de despesas e serialização CSV"
```

---

## Task 6: Geometria dos gráficos

**Files:**
- Create: `lib/finance/charts.ts`
- Test: `lib/finance/charts.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `interface Point { x: number; y: number }`
  - `interface BarLayout { x: number; y: number; width: number; height: number }`
  - `linearScale(domain: [number, number], range: [number, number]): (v: number) => number`
  - `linePoints(values: number[], width: number, height: number, max?: number): Point[]`
  - `areaPath(points: Point[], baseY: number): string`
  - `barLayout(series: { income: number; expenses: number }[], width: number, height: number): { income: BarLayout; expenses: BarLayout }[]`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/charts.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { linearScale, linePoints, areaPath, barLayout } from './charts'

describe('linearScale', () => {
  it('mapeia o domínio na imagem', () => {
    const escala = linearScale([0, 100], [0, 200])
    expect(escala(0)).toBe(0)
    expect(escala(50)).toBe(100)
    expect(escala(100)).toBe(200)
  })

  it('inverte quando a imagem é decrescente, como o eixo y do SVG', () => {
    const escala = linearScale([0, 100], [200, 0])
    expect(escala(0)).toBe(200)
    expect(escala(100)).toBe(0)
  })

  it('devolve o início da imagem quando o domínio é degenerado', () => {
    // Série toda em zero: sem esta guarda seria divisão por zero → NaN.
    const escala = linearScale([0, 0], [200, 0])
    expect(escala(0)).toBe(200)
    expect(Number.isNaN(escala(5))).toBe(false)
  })
})

describe('linePoints', () => {
  it('devolve lista vazia sem valores', () => {
    expect(linePoints([], 100, 50)).toEqual([])
  })

  it('distribui os pontos igualmente na largura', () => {
    const pontos = linePoints([0, 5, 10], 100, 50)
    expect(pontos.map((p) => p.x)).toEqual([0, 50, 100])
  })

  it('põe o maior valor no topo e o menor na base', () => {
    const pontos = linePoints([0, 10], 100, 50)
    expect(pontos[0].y).toBe(50)
    expect(pontos[1].y).toBe(0)
  })

  it('não gera NaN com um único valor', () => {
    const pontos = linePoints([42], 100, 50)
    expect(pontos).toHaveLength(1)
    expect(Number.isNaN(pontos[0].x)).toBe(false)
    expect(Number.isNaN(pontos[0].y)).toBe(false)
  })

  it('não gera NaN quando todos os valores são zero', () => {
    const pontos = linePoints([0, 0, 0], 100, 50)
    expect(pontos.every((p) => !Number.isNaN(p.y))).toBe(true)
    expect(pontos.every((p) => p.y === 50)).toBe(true)
  })

  it('aceita um máximo externo, para duas séries dividirem a mesma escala', () => {
    // Sem isso, cada série seria escalada pelo próprio máximo e as duas
    // linhas ficariam visualmente incomparáveis no gráfico de comparação.
    const pontos = linePoints([50], 100, 50, 100)
    expect(pontos[0].y).toBe(25)
  })

  it('ignora o máximo externo quando ele é menor que o maior valor da série', () => {
    // Guarda contra a linha sair do viewBox por cima.
    const pontos = linePoints([100], 100, 50, 10)
    expect(pontos[0].y).toBe(0)
  })
})

describe('areaPath', () => {
  it('devolve string vazia sem pontos', () => {
    expect(areaPath([], 50)).toBe('')
  })

  it('fecha o caminho na linha de base', () => {
    const caminho = areaPath(
      [
        { x: 0, y: 10 },
        { x: 100, y: 0 },
      ],
      50,
    )
    expect(caminho).toBe('M0 10 L100 0 L100 50 L0 50 Z')
  })

  it('não contém NaN', () => {
    const caminho = areaPath([{ x: 0, y: 0 }], 50)
    expect(caminho).not.toContain('NaN')
  })
})

describe('barLayout', () => {
  it('devolve lista vazia sem séries', () => {
    expect(barLayout([], 100, 50)).toEqual([])
  })

  it('dá altura proporcional ao maior valor das duas séries', () => {
    const barras = barLayout(
      [
        { income: 100, expenses: 50 },
        { income: 0, expenses: 0 },
      ],
      100,
      50,
    )

    expect(barras[0].income.height).toBe(50)
    expect(barras[0].expenses.height).toBe(25)
    expect(barras[1].income.height).toBe(0)
  })

  it('ancora as barras na base do gráfico', () => {
    const barras = barLayout([{ income: 100, expenses: 100 }], 100, 50)
    expect(barras[0].income.y).toBe(0)
    expect(barras[0].income.y + barras[0].income.height).toBe(50)
  })

  it('não gera NaN quando tudo é zero', () => {
    const barras = barLayout([{ income: 0, expenses: 0 }], 100, 50)
    expect(Number.isNaN(barras[0].income.height)).toBe(false)
    expect(barras[0].income.height).toBe(0)
  })

  it('não sobrepõe as barras de receita e despesa do mesmo grupo', () => {
    const barras = barLayout([{ income: 10, expenses: 10 }], 90, 50)
    const receita = barras[0].income
    const despesa = barras[0].expenses
    expect(receita.x + receita.width).toBeLessThanOrEqual(despesa.x)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- charts`
Expected: FAIL — "Failed to resolve import './charts'"

- [ ] **Step 3: Implementar `lib/finance/charts.ts`**

```ts
/**
 * Geometria pura dos gráficos: entra série, saem coordenadas. Nenhum DOM,
 * nenhum React — é o que permite testar as decisões numéricas sem montar
 * componente, e o que mantém os componentes de gráfico burros.
 */

export interface Point {
  x: number
  y: number
}

export interface BarLayout {
  x: number
  y: number
  width: number
  height: number
}

/** Duas casas bastam para SVG e evitam paths com 17 dígitos. */
function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function linearScale(
  domain: [number, number],
  range: [number, number],
): (value: number) => number {
  const [domainStart, domainEnd] = domain
  const [rangeStart, rangeEnd] = range
  const span = domainEnd - domainStart

  // Domínio degenerado acontece de verdade: mês sem nenhuma despesa deixa a
  // série toda em zero. Sem esta guarda, a divisão devolveria NaN e o path
  // do SVG sairia inválido.
  if (span === 0) return () => rangeStart

  return (value) => rangeStart + ((value - domainStart) / span) * (rangeEnd - rangeStart)
}

/**
 * O eixo y do SVG cresce para baixo, então a imagem vai de `height` (base)
 * a 0 (topo) — o maior valor da série fica no topo.
 *
 * `max` permite escalar duas séries pelo mesmo teto. Sem ele, o gráfico de
 * comparação escalaria cada linha pelo próprio máximo, e as duas ficariam
 * visualmente idênticas mesmo com valores muito diferentes.
 */
export function linePoints(
  values: number[],
  width: number,
  height: number,
  max?: number,
): Point[] {
  if (values.length === 0) return []

  const teto = Math.max(...values, max ?? 0)
  const toY = linearScale([0, teto], [height, 0])
  // Um único valor não tem espaçamento a distribuir; o ponto fica na
  // esquerda do viewBox em vez de dividir por zero.
  const step = values.length === 1 ? 0 : width / (values.length - 1)

  return values.map((value, index) => ({
    x: round2(index * step),
    y: round2(toY(value)),
  }))
}

/**
 * Fecha o contorno descendo até a linha de base e voltando, para o
 * preenchimento com gradiente do mockup ter uma área fechada.
 */
export function areaPath(points: Point[], baseY: number): string {
  if (points.length === 0) return ''

  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`)
    .join(' ')

  const first = points[0]
  const last = points[points.length - 1]

  return `${line} L${last.x} ${baseY} L${first.x} ${baseY} Z`
}

/**
 * Cada grupo (uma semana) recebe uma fatia da largura e comporta duas
 * barras — receita e despesa — com respiro entre os grupos. Dividir a
 * fatia em três dá exatamente isso.
 */
export function barLayout(
  series: { income: number; expenses: number }[],
  width: number,
  height: number,
): { income: BarLayout; expenses: BarLayout }[] {
  if (series.length === 0) return []

  const max = Math.max(0, ...series.flatMap((entry) => [entry.income, entry.expenses]))
  const toHeight = (value: number) => (max === 0 ? 0 : (value / max) * height)

  const groupWidth = width / series.length
  const barWidth = groupWidth / 3

  return series.map((entry, index) => {
    const groupX = index * groupWidth
    const incomeHeight = round2(toHeight(entry.income))
    const expenseHeight = round2(toHeight(entry.expenses))

    return {
      income: {
        x: round2(groupX + barWidth * 0.5),
        y: round2(height - incomeHeight),
        width: round2(barWidth),
        height: incomeHeight,
      },
      expenses: {
        x: round2(groupX + barWidth * 1.5),
        y: round2(height - expenseHeight),
        width: round2(barWidth),
        height: expenseHeight,
      },
    }
  })
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- charts`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/charts.ts lib/finance/charts.test.ts
git commit -m "feat: adiciona geometria pura dos gráficos SVG"
```

---

## Task 7: Consultas de relatório em `lib/db/`

**Files:**
- Create: `lib/db/reports.ts`
- Test: `lib/db/reports.test.ts`

**Interfaces:**
- Consumes: `prisma` de `./client`; `AccountBalance` de `@/lib/finance/netWorth`; `AggregableTransaction` de `@/lib/finance/series`
- Produces:
  - `interface ReportTransaction extends AggregableTransaction { id: string; description: string; categoryName: string | null; categoryColor: string | null; accountName: string | null }`
  - `findTransactionsInRange(userId: string, from: Date, to: Date): Promise<ReportTransaction[]>`
  - `findAccountBalances(userId: string): Promise<AccountBalance[]>`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/db/reports.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { findTransactionsInRange, findAccountBalances } from './reports'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/transactions.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/reports (integração)', () => {
  let userA: string
  let userB: string
  let accountA: string
  let categoryA: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `rep-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `rep-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const account = await prisma.account.create({
      data: {
        userId: userA,
        nome: 'Conta corrente',
        instituicao: 'Nubank',
        tipo: 'CORRENTE',
        moeda: 'BRL',
        saldoAtual: 150_000,
      },
    })
    accountA = account.id

    const category = await prisma.category.create({
      data: { userId: userA, nome: 'Alimentação', icone: '🍽️', cor: '#abc', tipo: 'DESPESA' },
    })
    categoryA = category.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('traz só transações dentro do intervalo', async () => {
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-08-10T00:00:00Z'),
        valor: 1_000,
        descricao: 'Dentro',
        tipo: 'DESPESA',
        accountId: accountA,
      },
    })
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-09-10T00:00:00Z'),
        valor: 2_000,
        descricao: 'Fora',
        tipo: 'DESPESA',
        accountId: accountA,
      },
    })

    const found = await findTransactionsInRange(
      userA,
      new Date('2026-08-01T00:00:00Z'),
      new Date('2026-08-31T23:59:59.999Z'),
    )

    const descriptions = found.map((t) => t.description)
    expect(descriptions).toContain('Dentro')
    expect(descriptions).not.toContain('Fora')
  })

  it('não traz transação PENDENTE_REVISAO', async () => {
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-10-05T00:00:00Z'),
        valor: 5_000,
        descricao: 'Aguardando revisão',
        tipo: 'DESPESA',
        status: 'PENDENTE_REVISAO',
        accountId: accountA,
      },
    })

    const found = await findTransactionsInRange(
      userA,
      new Date('2026-10-01T00:00:00Z'),
      new Date('2026-10-31T23:59:59.999Z'),
    )

    expect(found.map((t) => t.description)).not.toContain('Aguardando revisão')
  })

  it('não traz transação de outro usuário', async () => {
    const found = await findTransactionsInRange(
      userB,
      new Date('2026-08-01T00:00:00Z'),
      new Date('2026-08-31T23:59:59.999Z'),
    )
    expect(found).toEqual([])
  })

  it('traduz os campos do schema para o domínio em inglês', async () => {
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-11-04T00:00:00Z'),
        valor: 7_700,
        descricao: 'Padaria',
        tipo: 'DESPESA',
        accountId: accountA,
        categoryId: categoryA,
      },
    })

    const [transaction] = await findTransactionsInRange(
      userA,
      new Date('2026-11-01T00:00:00Z'),
      new Date('2026-11-30T23:59:59.999Z'),
    )

    expect(transaction.amount).toBe(7_700)
    expect(transaction.kind).toBe('DESPESA')
    expect(transaction.description).toBe('Padaria')
    expect(transaction.categoryName).toBe('Alimentação')
    expect(transaction.accountName).toBe('Conta corrente')
    expect(transaction.date).toEqual(new Date('2026-11-04T00:00:00Z'))
  })

  it('traduz os saldos das contas', async () => {
    const balances = await findAccountBalances(userA)

    expect(balances).toEqual([
      { name: 'Conta corrente', institution: 'Nubank', type: 'CORRENTE', balance: 150_000 },
    ])
  })

  it('não traz conta arquivada', async () => {
    const archived = await prisma.account.create({
      data: {
        userId: userA,
        nome: 'Conta velha',
        tipo: 'CORRENTE',
        moeda: 'BRL',
        saldoAtual: 999,
        arquivada: true,
      },
    })

    const balances = await findAccountBalances(userA)
    expect(balances.map((c) => c.name)).not.toContain('Conta velha')

    await prisma.account.delete({ where: { id: archived.id } })
  })

  it('não traz conta de outro usuário', async () => {
    expect(await findAccountBalances(userB)).toEqual([])
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Pré-requisito: banco de teste rodando (`docker compose up -d`).

Run: `npm test -- db/reports`
Expected: FAIL — "Failed to resolve import './reports'"

- [ ] **Step 3: Implementar `lib/db/reports.ts`**

```ts
import type { Account, Prisma } from '@prisma/client'
import type { AccountBalance } from '@/lib/finance/netWorth'
import type { AggregableTransaction } from '@/lib/finance/series'
import { prisma } from './client'

const INCLUDE = {
  category: true,
  account: true,
  creditCard: true,
} satisfies Prisma.TransactionInclude

/**
 * Estende o mínimo que as agregações precisam com o que a interface exibe
 * (descrição, nome e cor da categoria, nome da conta), para as telas não
 * precisarem de um segundo lookup por id.
 */
export interface ReportTransaction extends AggregableTransaction {
  id: string
  description: string
  categoryName: string | null
  categoryColor: string | null
  accountName: string | null
}

/**
 * Uma única consulta de janela alimenta a tela inteira: as agregações são
 * funções puras sobre este resultado, não `groupBy` no banco (ver spec,
 * seção 3).
 *
 * Só `CONFIRMADA`, pela mesma razão de `listTransactions`: linha importada e
 * ainda não revisada não entra no `saldoAtual` da conta, então também não
 * pode entrar nos gráficos — o Dashboard ficaria incoerente com Contas.
 */
export async function findTransactionsInRange(
  userId: string,
  from: Date,
  to: Date,
): Promise<ReportTransaction[]> {
  const rows = await prisma.transaction.findMany({
    where: { userId, status: 'CONFIRMADA', data: { gte: from, lte: to } },
    include: INCLUDE,
    orderBy: { data: 'desc' },
  })

  return rows.map((row) => ({
    id: row.id,
    date: row.data,
    amount: row.valor,
    kind: row.tipo,
    categoryId: row.categoryId,
    description: row.descricao,
    categoryName: row.category?.nome ?? null,
    categoryColor: row.category?.cor ?? null,
    // Transação de cartão não tem conta; mostrar o nome do cartão é mais
    // útil que deixar em branco.
    accountName: row.account?.nome ?? row.creditCard?.nome ?? null,
  }))
}

export async function findAccountBalances(userId: string): Promise<AccountBalance[]> {
  const accounts = await prisma.account.findMany({
    where: { userId, arquivada: false },
    orderBy: { criadoEm: 'asc' },
  })

  return accounts.map(toAccountBalance)
}

/**
 * Ponto único de tradução entre os campos em português do schema e os tipos
 * de domínio em inglês. Concentrar aqui é o que permite lib/finance/ ser
 * inteiramente inglês sem tocar no Prisma.
 */
function toAccountBalance(account: Account): AccountBalance {
  return {
    name: account.nome,
    institution: account.instituicao,
    type: account.tipo,
    balance: account.saldoAtual,
  }
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- db/reports`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 6: Commit**

```bash
git add lib/db/reports.ts lib/db/reports.test.ts
git commit -m "feat: adiciona consultas de relatório com tradução para o domínio"
```

---

## Task 8: Componentes de gráfico

**Files:**
- Create: `components/charts/AreaChart.tsx`, `components/charts/BarChart.tsx`
- Test: `components/charts/AreaChart.test.tsx`, `components/charts/BarChart.test.tsx`

**Interfaces:**
- Consumes: `linePoints`, `areaPath`, `barLayout` de `@/lib/finance/charts`
- Produces:
  - `<AreaChart values comparisonValues? formatValue pointLabel axisLabels interactive? />`
  - `<BarChart series formatValue />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `components/charts/AreaChart.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AreaChart } from './AreaChart'

function renderChart(props: Partial<React.ComponentProps<typeof AreaChart>> = {}) {
  return render(
    <AreaChart
      values={[100, 300, 200]}
      formatValue={(v) => `R$ ${v}`}
      pointLabel={(i) => `Dia ${i + 1}`}
      axisLabels={{ left: '01/07', right: '03/07' }}
      {...props}
    />,
  )
}

describe('AreaChart', () => {
  it('mostra o estado vazio quando não há valores', () => {
    renderChart({ values: [] })
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('mostra o estado vazio quando todos os valores são zero', () => {
    renderChart({ values: [0, 0, 0] })
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('desenha a linha e a área quando há dados', () => {
    const { container } = renderChart()
    expect(container.querySelector('polyline')).toBeInTheDocument()
    expect(container.querySelector('path')).toBeInTheDocument()
  })

  it('não gera coordenadas NaN', () => {
    const { container } = renderChart({ values: [5] })
    expect(container.innerHTML).not.toContain('NaN')
  })

  it('desenha a série de comparação tracejada quando recebida', () => {
    const { container } = renderChart({ comparisonValues: [50, 100, 150] })
    const dashed = container.querySelector('polyline[stroke-dasharray]')
    expect(dashed).toBeInTheDocument()
  })

  it('não desenha comparação quando não recebe a série', () => {
    const { container } = renderChart()
    expect(container.querySelector('polyline[stroke-dasharray]')).not.toBeInTheDocument()
  })

  it('mostra os rótulos do eixo', () => {
    renderChart()
    expect(screen.getByText('01/07')).toBeInTheDocument()
    expect(screen.getByText('03/07')).toBeInTheDocument()
  })

  it('mostra o tooltip ao passar o mouse quando é interativo', () => {
    const { container } = renderChart({ interactive: true })
    const targets = container.querySelectorAll('circle[data-hover-target]')

    fireEvent.mouseEnter(targets[1])

    expect(screen.getByText('Dia 2')).toBeInTheDocument()
    expect(screen.getByText('R$ 300')).toBeInTheDocument()
  })

  it('não cria alvos de hover quando não é interativo', () => {
    const { container } = renderChart()
    expect(container.querySelectorAll('circle[data-hover-target]')).toHaveLength(0)
  })
})
```

Criar `components/charts/BarChart.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BarChart } from './BarChart'

function renderChart(props: Partial<React.ComponentProps<typeof BarChart>> = {}) {
  return render(
    <BarChart
      series={[
        { label: 'S1', income: 1000, expenses: 400 },
        { label: 'S2', income: 0, expenses: 800 },
      ]}
      formatValue={(v) => `R$ ${v}`}
      {...props}
    />,
  )
}

describe('BarChart', () => {
  it('mostra o estado vazio sem séries', () => {
    renderChart({ series: [] })
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('mostra o estado vazio quando tudo é zero', () => {
    renderChart({ series: [{ label: 'S1', income: 0, expenses: 0 }] })
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('desenha duas barras por grupo', () => {
    const { container } = renderChart()
    expect(container.querySelectorAll('rect')).toHaveLength(4)
  })

  it('mostra o rótulo de cada grupo', () => {
    renderChart()
    expect(screen.getByText('S1')).toBeInTheDocument()
    expect(screen.getByText('S2')).toBeInTheDocument()
  })

  it('não gera coordenadas NaN', () => {
    const { container } = renderChart()
    expect(container.innerHTML).not.toContain('NaN')
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- AreaChart BarChart`
Expected: FAIL — "Failed to resolve import './AreaChart'"

- [ ] **Step 3: Implementar `components/charts/AreaChart.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { linePoints, areaPath } from '@/lib/finance/charts'

const WIDTH = 640
const HEIGHT = 200

interface AreaChartProps {
  values: number[]
  /** Série do mês anterior, desenhada tracejada. Ausente = sem comparação. */
  comparisonValues?: number[]
  formatValue: (value: number) => string
  pointLabel: (index: number) => string
  axisLabels: { left: string; right: string }
  /** Liga guia vertical e tooltip no hover. */
  interactive?: boolean
}

export function AreaChart({
  values,
  comparisonValues,
  formatValue,
  pointLabel,
  axisLabels,
  interactive = false,
}: AreaChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)

  // Série toda em zero não é "um gráfico rasteiro", é ausência de dado —
  // desenhar a linha na base sugeriria que houve movimento de valor zero.
  const hasData = values.some((value) => value !== 0)
  if (!hasData) {
    return (
      <div className="flex h-50 items-center justify-center text-[13px] text-ink-soft">
        Sem dados neste período
      </div>
    )
  }

  // As duas séries dividem o mesmo teto, senão a comparação não diria nada:
  // cada linha seria escalada pelo próprio máximo e as duas sairiam com o
  // mesmo desenho, independentemente dos valores.
  const ceiling = Math.max(...values, ...(comparisonValues ?? []))
  const points = linePoints(values, WIDTH, HEIGHT, ceiling)
  const comparisonPoints = comparisonValues
    ? linePoints(comparisonValues, WIDTH, HEIGHT, ceiling)
    : null

  const hovered = hoverIndex !== null ? points[hoverIndex] : null

  return (
    <div>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" height={HEIGHT} className="overflow-visible">
        <defs>
          <linearGradient id="areaChartFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        <line x1="0" y1={HEIGHT / 3} x2={WIDTH} y2={HEIGHT / 3} stroke="var(--color-line)" strokeDasharray="3 3" />
        <line x1="0" y1={(HEIGHT / 3) * 2} x2={WIDTH} y2={(HEIGHT / 3) * 2} stroke="var(--color-line)" strokeDasharray="3 3" />
        <line x1="0" y1={HEIGHT} x2={WIDTH} y2={HEIGHT} stroke="var(--color-line)" />

        {comparisonPoints && (
          <polyline
            points={comparisonPoints.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke="var(--color-ink-faint)"
            strokeWidth="1.75"
            strokeDasharray="4 4"
            strokeLinecap="round"
          />
        )}

        <path d={areaPath(points, HEIGHT)} fill="url(#areaChartFill)" />
        <polyline
          points={points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {interactive &&
          points.map((point, index) => (
            <circle
              key={index}
              data-hover-target=""
              cx={point.x}
              cy={point.y}
              r="12"
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHoverIndex(index)}
              onMouseLeave={() => setHoverIndex(null)}
            />
          ))}

        {hovered && (
          <>
            <line x1={hovered.x} y1="0" x2={hovered.x} y2={HEIGHT} stroke="var(--color-line)" />
            <circle cx={hovered.x} cy={hovered.y} r="4.5" fill="var(--color-accent)" stroke="var(--color-surface)" strokeWidth="2" />
          </>
        )}
      </svg>

      {hovered && hoverIndex !== null && (
        <div className="mt-2 flex justify-center gap-2 text-[12px]">
          <span className="text-ink-soft">{pointLabel(hoverIndex)}</span>
          <span className="font-semibold text-ink">{formatValue(values[hoverIndex])}</span>
        </div>
      )}

      <div className="mt-1 flex justify-between text-[11px] text-ink-soft">
        <span>{axisLabels.left}</span>
        <span>{axisLabels.right}</span>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Implementar `components/charts/BarChart.tsx`**

```tsx
import { barLayout } from '@/lib/finance/charts'

const WIDTH = 400
const HEIGHT = 180

interface BarChartProps {
  series: { label: string; income: number; expenses: number }[]
  formatValue: (value: number) => string
}

/**
 * Server Component: não tem estado nem hover. É usado pelo Fluxo de caixa
 * (Dashboard, todo servidor) e por Receita x Despesa (Relatórios).
 */
export function BarChart({ series, formatValue }: BarChartProps) {
  const hasData = series.some((entry) => entry.income !== 0 || entry.expenses !== 0)
  if (!hasData) {
    return (
      <div className="flex h-45 items-center justify-center text-[13px] text-ink-soft">
        Sem dados neste período
      </div>
    )
  }

  const bars = barLayout(series, WIDTH, HEIGHT)

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT + 24}`} width="100%" height={HEIGHT + 24} className="overflow-visible">
      <line x1="0" y1={HEIGHT} x2={WIDTH} y2={HEIGHT} stroke="var(--color-line)" />

      {bars.map((group, index) => (
        <g key={series[index].label}>
          <rect
            x={group.income.x}
            y={group.income.y}
            width={group.income.width}
            height={group.income.height}
            rx="4"
            fill="var(--color-success)"
          >
            <title>{`Receitas ${series[index].label}: ${formatValue(series[index].income)}`}</title>
          </rect>
          <rect
            x={group.expenses.x}
            y={group.expenses.y}
            width={group.expenses.width}
            height={group.expenses.height}
            rx="4"
            fill="var(--color-danger)"
          >
            <title>{`Despesas ${series[index].label}: ${formatValue(series[index].expenses)}`}</title>
          </rect>
          <text
            x={group.income.x + group.income.width}
            y={HEIGHT + 16}
            fontSize="11.5"
            textAnchor="middle"
            fill="var(--color-ink-soft)"
          >
            {series[index].label}
          </text>
        </g>
      ))}
    </svg>
  )
}
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- AreaChart BarChart`
Expected: PASS — todos os testes passando.

- [ ] **Step 6: Commit**

```bash
git add components/charts/
git commit -m "feat: adiciona componentes de gráfico de área e de barras"
```

---

## Task 9: Cards de resumo do Dashboard e blocos desabilitados

**Files:**
- Create: `app/(app)/dashboard/SummaryCard.tsx`, `app/(app)/dashboard/BudgetCard.tsx`, `app/(app)/dashboard/EchoPanel.tsx`
- Test: `app/(app)/dashboard/SummaryCard.test.tsx`

**Interfaces:**
- Consumes: `Card`, `CardTitle` de `@/components/ui/Card`; `formatMoney` de `@/lib/finance/money`
- Produces:
  - `<SummaryCard title={string} value={number} currency={Currency} breakdown={{ label: string; amount: number }[]} />`
  - `<BudgetCard />` — sem props, sempre desabilitado
  - `<EchoPanel />` — sem props, sempre desabilitado

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/dashboard/SummaryCard.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SummaryCard } from './SummaryCard'
import { BudgetCard } from './BudgetCard'
import { EchoPanel } from './EchoPanel'

describe('SummaryCard', () => {
  it('mostra título e valor formatado', () => {
    render(<SummaryCard title="Patrimônio total" value={150_000} currency="BRL" breakdown={[]} />)

    expect(screen.getByText('Patrimônio total')).toBeInTheDocument()
    expect(screen.getByText('R$ 1.500,00')).toBeInTheDocument()
  })

  it('mostra o detalhamento quando existe', () => {
    render(
      <SummaryCard
        title="Saldo disponível"
        value={140_000}
        currency="BRL"
        breakdown={[
          { label: 'Nubank', amount: 100_000 },
          { label: 'Itaú', amount: 40_000 },
        ]}
      />,
    )

    expect(screen.getByText('Nubank')).toBeInTheDocument()
    expect(screen.getByText('Itaú')).toBeInTheDocument()
  })

  it('convida a cadastrar conta quando está zerado e sem detalhamento', () => {
    render(<SummaryCard title="Patrimônio total" value={0} currency="BRL" breakdown={[]} />)
    expect(screen.getByText('Cadastre uma conta para ver seu patrimônio')).toBeInTheDocument()
  })
})

describe('BudgetCard', () => {
  it('renderiza desabilitado, com aviso de em breve', () => {
    render(<BudgetCard />)

    expect(screen.getByText('Orçamento do mês')).toBeInTheDocument()
    expect(screen.getByText('em breve')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Orçamento do mês' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})

describe('EchoPanel', () => {
  it('renderiza desabilitado, com aviso de em breve', () => {
    render(<EchoPanel />)

    expect(screen.getByText('Echo')).toBeInTheDocument()
    expect(screen.getByText('em breve')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Echo' })).toHaveAttribute('aria-disabled', 'true')
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- SummaryCard`
Expected: FAIL — "Failed to resolve import './SummaryCard'"

- [ ] **Step 3: Implementar `app/(app)/dashboard/SummaryCard.tsx`**

```tsx
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'

interface SummaryCardProps {
  title: string
  value: number
  currency: Currency
  breakdown: { label: string; amount: number }[]
}

/**
 * Um componente para os dois cards do topo — "Patrimônio total" e "Saldo
 * disponível" — porque o design os desenha com a mesma estrutura: rótulo,
 * número grande e um detalhamento em linha.
 */
export function SummaryCard({ title, value, currency, breakdown }: SummaryCardProps) {
  return (
    <Card>
      <div className="text-[13.5px] font-medium text-ink-soft">{title}</div>

      <div className="mt-3 text-[clamp(26px,3.1vw,34px)] font-bold tracking-[-0.025em] text-ink-strong tabular-nums">
        {formatMoney(value, currency)}
      </div>

      {breakdown.length > 0 ? (
        <div className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1.5">
          {breakdown.map((item) => (
            <div key={item.label} className="text-[12.5px] text-ink-soft">
              {item.label}{' '}
              <span className="font-semibold text-ink">{formatMoney(item.amount, currency)}</span>
            </div>
          ))}
        </div>
      ) : (
        value === 0 && (
          <div className="mt-3.5 text-[12.5px] text-ink-soft">
            Cadastre uma conta para ver seu patrimônio
          </div>
        )
      )}
    </Card>
  )
}
```

- [ ] **Step 4: Implementar `app/(app)/dashboard/BudgetCard.tsx` e `EchoPanel.tsx`**

Criar `app/(app)/dashboard/BudgetCard.tsx`:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Placeholder desabilitado: o orçamento depende do modelo `Budget`, que é do
 * Sub-projeto 5. Mesmo padrão da aba "Regras automáticas", que ficou
 * desabilitada durante o Sub-projeto 1 — mantém o layout do design fiel
 * desde já e sinaliza que o espaço tem dono.
 */
export function BudgetCard() {
  return (
    <Card className="opacity-60">
      <div
        role="group"
        aria-label="Orçamento do mês"
        aria-disabled="true"
        className="flex items-center justify-between gap-2"
      >
        <CardTitle>Orçamento do mês</CardTitle>
        <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold text-ink-faint">
          em breve
        </span>
      </div>

      <div className="mt-3 text-[13px] text-ink-soft">
        Defina um limite mensal para acompanhar quanto ainda dá para gastar.
      </div>
    </Card>
  )
}
```

Criar `app/(app)/dashboard/EchoPanel.tsx`:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Placeholder desabilitado: os insights são do Sub-projeto 6. Ver BudgetCard
 * para a razão de renderizar o bloco em vez de omiti-lo.
 */
export function EchoPanel() {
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
        Seu copiloto financeiro vai comentar seus gastos por aqui.
      </div>
    </Card>
  )
}
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- SummaryCard`
Expected: PASS — todos os testes passando.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/dashboard/SummaryCard.tsx" "app/(app)/dashboard/BudgetCard.tsx" "app/(app)/dashboard/EchoPanel.tsx" "app/(app)/dashboard/SummaryCard.test.tsx"
git commit -m "feat: adiciona cards de resumo e placeholders do Dashboard"
```

---

## Task 10: Blocos de análise do Dashboard

**Files:**
- Create: `app/(app)/dashboard/CategoryBreakdown.tsx`, `app/(app)/dashboard/CashFlow.tsx`, `app/(app)/dashboard/RecentTransactions.tsx`
- Test: `app/(app)/dashboard/CategoryBreakdown.test.tsx`

**Interfaces:**
- Consumes: `CategoryComparison` de `@/lib/finance/categoryStats`; `WeeklyPoint` de `@/lib/finance/series`; `ReportTransaction` de `@/lib/db/reports`; `BarChart` de `@/components/charts/BarChart`
- Produces:
  - `<CategoryBreakdown rows categoryNames categoryColors currency />`
  - `<CashFlow weeks currency />`
  - `<RecentTransactions transactions currency />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/dashboard/CategoryBreakdown.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CategoryBreakdown } from './CategoryBreakdown'
import { CashFlow } from './CashFlow'
import { RecentTransactions } from './RecentTransactions'
import type { CategoryComparison } from '@/lib/finance/categoryStats'

function row(overrides: Partial<CategoryComparison> = {}): CategoryComparison {
  return {
    categoryId: overrides.categoryId ?? 'cat-1',
    amount: overrides.amount ?? 10_000,
    previousAmount: overrides.previousAmount ?? 8_000,
    deltaPct: overrides.deltaPct !== undefined ? overrides.deltaPct : 25,
    barPct: overrides.barPct ?? 100,
    previousMarkerPct: overrides.previousMarkerPct ?? 80,
    needsAttention: overrides.needsAttention ?? false,
  }
}

const NAMES = { 'cat-1': 'Alimentação' }
const COLORS = { 'cat-1': '#ff0000' }

describe('CategoryBreakdown', () => {
  it('mostra o estado vazio sem linhas', () => {
    render(<CategoryBreakdown rows={[]} categoryNames={{}} categoryColors={{}} currency="BRL" />)
    expect(screen.getByText('Nenhuma despesa neste mês')).toBeInTheDocument()
  })

  it('mostra nome, valor e variação da categoria', () => {
    render(
      <CategoryBreakdown rows={[row()]} categoryNames={NAMES} categoryColors={COLORS} currency="BRL" />,
    )

    expect(screen.getByText('Alimentação')).toBeInTheDocument()
    expect(screen.getByText('R$ 100,00')).toBeInTheDocument()
    expect(screen.getByText('+25%')).toBeInTheDocument()
  })

  it('mostra travessão quando não há mês anterior para comparar', () => {
    render(
      <CategoryBreakdown
        rows={[row({ deltaPct: null })]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('mostra a tag de atenção quando a linha pede', () => {
    render(
      <CategoryBreakdown
        rows={[row({ needsAttention: true })]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )
    expect(screen.getByText('atenção')).toBeInTheDocument()
  })

  it('não mostra a tag de atenção quando a linha não pede', () => {
    render(
      <CategoryBreakdown rows={[row()]} categoryNames={NAMES} categoryColors={COLORS} currency="BRL" />,
    )
    expect(screen.queryByText('atenção')).not.toBeInTheDocument()
  })
})

describe('CashFlow', () => {
  it('mostra o estado vazio quando não há movimento', () => {
    render(<CashFlow weeks={[{ label: 'S1', income: 0, expenses: 0, net: 0 }]} currency="BRL" />)
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('desenha as barras quando há movimento', () => {
    const { container } = render(
      <CashFlow weeks={[{ label: 'S1', income: 10_000, expenses: 4_000, net: 6_000 }]} currency="BRL" />,
    )
    expect(container.querySelectorAll('rect').length).toBeGreaterThan(0)
  })
})

describe('RecentTransactions', () => {
  it('convida a lançar quando a lista está vazia', () => {
    render(<RecentTransactions transactions={[]} currency="BRL" />)
    expect(screen.getByText('Nenhuma transação ainda')).toBeInTheDocument()
  })

  it('lista as transações com descrição e valor', () => {
    render(
      <RecentTransactions
        currency="BRL"
        transactions={[
          {
            id: 't1',
            date: new Date('2026-07-20T00:00:00Z'),
            amount: 3_450,
            kind: 'DESPESA',
            categoryId: 'cat-1',
            description: 'Supermercado',
            categoryName: 'Alimentação',
            categoryColor: '#f00',
            accountName: 'Conta corrente',
          },
        ]}
      />,
    )

    expect(screen.getByText('Supermercado')).toBeInTheDocument()
    expect(screen.getByText('-R$ 34,50')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- CategoryBreakdown`
Expected: FAIL — "Failed to resolve import './CategoryBreakdown'"

- [ ] **Step 3: Implementar `app/(app)/dashboard/CategoryBreakdown.tsx`**

```tsx
import { Card, CardTitle } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CategoryComparison } from '@/lib/finance/categoryStats'

interface CategoryBreakdownProps {
  rows: CategoryComparison[]
  categoryNames: Record<string, string>
  categoryColors: Record<string, string>
  currency: Currency
}

function DeltaLabel({ deltaPct }: { deltaPct: number | null }) {
  // Travessão em vez de "0%" ou "∞": não havia mês anterior para comparar,
  // e inventar um número seria mentir.
  if (deltaPct === null) {
    return <span className="text-[11.5px] font-semibold text-ink-faint">—</span>
  }

  const increased = deltaPct > 0
  // Template string, e não nós JSX adjacentes: "+", "25" e "%" separados
  // viram três text nodes, e uma busca por "+25%" no teste fica frágil.
  return (
    <span className={`text-[11.5px] font-semibold ${increased ? 'text-danger' : 'text-success'}`}>
      {`${increased ? '+' : ''}${deltaPct}%`}
    </span>
  )
}

export function CategoryBreakdown({
  rows,
  categoryNames,
  categoryColors,
  currency,
}: CategoryBreakdownProps) {
  return (
    <Card>
      <CardTitle>Distribuição por categoria</CardTitle>
      <div className="mt-1 text-[12px] text-ink-soft">vs. mês anterior</div>

      {rows.length === 0 ? (
        <div className="mt-6 text-center text-[13px] text-ink-soft">
          Nenhuma despesa neste mês
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3.5">
          {rows.map((row) => (
            <div key={row.categoryId}>
              <div className="mb-1.5 flex items-center gap-2">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: categoryColors[row.categoryId] ?? 'var(--color-accent)' }}
                />
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">
                  {categoryNames[row.categoryId] ?? 'Sem categoria'}
                </span>

                {row.needsAttention && (
                  <span className="rounded-full bg-field px-1.75 py-0.25 text-[10.5px] font-semibold text-warning">
                    atenção
                  </span>
                )}

                <DeltaLabel deltaPct={row.deltaPct} />

                <span className="w-18.5 shrink-0 text-right text-[12.5px] font-semibold text-ink tabular-nums">
                  {formatMoney(row.amount, currency)}
                </span>
              </div>

              <div className="relative h-2 rounded-sm bg-field">
                <div
                  className="absolute top-0 left-0 h-full rounded-sm transition-[width]"
                  style={{
                    width: `${row.barPct}%`,
                    background: categoryColors[row.categoryId] ?? 'var(--color-accent)',
                  }}
                />
                {/* Marcador do mês anterior, na mesma escala da barra. */}
                <div
                  className="absolute -top-0.5 h-3 w-0.5 bg-ink-strong opacity-50"
                  style={{ left: `${row.previousMarkerPct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
```

- [ ] **Step 4: Implementar `CashFlow.tsx` e `RecentTransactions.tsx`**

Criar `app/(app)/dashboard/CashFlow.tsx`:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'
import { BarChart } from '@/components/charts/BarChart'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { WeeklyPoint } from '@/lib/finance/series'

export function CashFlow({ weeks, currency }: { weeks: WeeklyPoint[]; currency: Currency }) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Fluxo de caixa</CardTitle>
        <div className="flex items-center gap-3.5 text-[12px] text-ink-soft">
          <span className="flex items-center gap-1.5">
            <span className="size-2.25 rounded-xs bg-success" />
            Receitas
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.25 rounded-xs bg-danger" />
            Despesas
          </span>
        </div>
      </div>

      <div className="mt-3.5">
        <BarChart series={weeks} formatValue={(value) => formatMoney(value, currency)} />
      </div>
    </Card>
  )
}
```

Criar `app/(app)/dashboard/RecentTransactions.tsx`:

```tsx
import Link from 'next/link'
import { Card, CardTitle } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { ReportTransaction } from '@/lib/db/reports'

export function RecentTransactions({
  transactions,
  currency,
}: {
  transactions: ReportTransaction[]
  currency: Currency
}) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Últimas transações</CardTitle>
        <Link href="/transacoes" className="text-[12.5px] font-semibold text-accent">
          Ver todas →
        </Link>
      </div>

      {transactions.length === 0 ? (
        <div className="mt-6 text-center text-[13px] text-ink-soft">Nenhuma transação ainda</div>
      ) : (
        <div className="mt-3.5 flex flex-col">
          {transactions.map((transaction) => (
            <div
              key={transaction.id}
              className="flex items-center gap-2.75 border-b border-line py-2.5 last:border-b-0"
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: transaction.categoryColor ?? 'var(--color-ink-faint)' }}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-ink">
                  {transaction.description}
                </div>
                <div className="mt-0.25 text-[11.5px] text-ink-soft">
                  {[transaction.categoryName ?? 'Sem categoria', transaction.accountName]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              <div
                className={`text-[13px] font-semibold tabular-nums ${
                  transaction.kind === 'RECEITA' ? 'text-success' : 'text-ink'
                }`}
              >
                {`${transaction.kind === 'RECEITA' ? '' : '-'}${formatMoney(transaction.amount, currency)}`}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- CategoryBreakdown`
Expected: PASS — todos os testes passando.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/dashboard/CategoryBreakdown.tsx" "app/(app)/dashboard/CashFlow.tsx" "app/(app)/dashboard/RecentTransactions.tsx" "app/(app)/dashboard/CategoryBreakdown.test.tsx"
git commit -m "feat: adiciona blocos de análise do Dashboard"
```

---

## Task 11: Montar a página do Dashboard

**Files:**
- Modify: `app/(app)/dashboard/page.tsx` (substitui `<EmConstrucao />`)

**Interfaces:**
- Consumes: `auth` de `@/lib/auth`; `getProfile` de `@/lib/db/profile`; `listCategories` de `@/lib/db/categories`; `findTransactionsInRange`, `findAccountBalances` de `@/lib/db/reports`; todas as funções puras das Tasks 1–4; os componentes das Tasks 9–10
- Produces: rota `/dashboard` renderizada

- [ ] **Step 1: Implementar `app/(app)/dashboard/page.tsx`**

```tsx
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { listCategories } from '@/lib/db/categories'
import { findTransactionsInRange, findAccountBalances } from '@/lib/db/reports'
import { hojeLocal } from '@/lib/utils/hojeLocal'
import { startOfMonth, endOfMonth, previousMonth } from '@/lib/finance/period'
import { computeNetWorth } from '@/lib/finance/netWorth'
import { computeWeeklySeries } from '@/lib/finance/series'
import { compareCategories } from '@/lib/finance/categoryStats'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { CardEyebrow } from '@/components/ui/Card'
import { SummaryCard } from './SummaryCard'
import { BudgetCard } from './BudgetCard'
import { EchoPanel } from './EchoPanel'
import { CategoryBreakdown } from './CategoryBreakdown'
import { CashFlow } from './CashFlow'
import { RecentTransactions } from './RecentTransactions'

/**
 * Server Component do início ao fim: o Dashboard não tem interação que mude
 * dados, e a geometria dos gráficos é calculada aqui. O único Client
 * Component no caminho é o CabecalhoPagina, que já existia.
 */
export default async function DashboardPage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = hojeLocal()
  const currentMonth = startOfMonth(today)
  const previousMonthDate = previousMonth(today)

  // Uma consulta só cobre os dois meses; separar em duas iria ao banco duas
  // vezes para os mesmos dados.
  const [transactions, accounts, categories, profile] = await Promise.all([
    findTransactionsInRange(userId, previousMonthDate, endOfMonth(today)),
    findAccountBalances(userId),
    listCategories(userId),
    getProfile(userId),
  ])

  const currentMonthTx = transactions.filter((t) => t.date >= currentMonth)
  const previousMonthTx = transactions.filter((t) => t.date < currentMonth)

  const netWorth = computeNetWorth(accounts)
  const weeklySeries = computeWeeklySeries(currentMonthTx, currentMonth)
  const categoryComparison = compareCategories(currentMonthTx, previousMonthTx)

  const categoryNames = Object.fromEntries(categories.map((c) => [c.id, c.nome]))
  const categoryColors = Object.fromEntries(categories.map((c) => [c.id, c.cor]))

  const currency = profile!.moedaBase

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Dashboard"
        subtitulo="Sua vida financeira em um lugar só"
        nomeUsuario={profile!.nome}
        email={session.user!.email ?? ''}
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>Visão geral</CardEyebrow>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4.5">
          <SummaryCard
            title="Patrimônio total"
            value={netWorth.total}
            currency={currency}
            breakdown={[
              { label: 'Investido', amount: netWorth.invested },
              { label: 'Reserva', amount: netWorth.savings },
            ]}
          />
          <SummaryCard
            title="Saldo disponível"
            value={netWorth.available}
            currency={currency}
            breakdown={netWorth.byInstitution}
          />
        </div>
        <BudgetCard />
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Análise do mês</CardEyebrow>
        <CategoryBreakdown
          rows={categoryComparison}
          categoryNames={categoryNames}
          categoryColors={categoryColors}
          currency={currency}
        />
        <CashFlow weeks={weeklySeries} currency={currency} />
      </section>

      <section className="flex flex-col gap-3 pb-2.5">
        <CardEyebrow>Detalhes do mês</CardEyebrow>
        <RecentTransactions transactions={currentMonthTx.slice(0, 5)} currency={currency} />
        <EchoPanel />
      </section>
    </div>
  )
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 3: Rodar a suíte para garantir que nada quebrou**

Run: `npm test`
Expected: PASS — todos os testes passando.

- [ ] **Step 4: Conferir a tela no navegador**

Run: `npm run dev`

Abrir `http://localhost:3000/dashboard`. Conferir: os dois cards de resumo, o card de orçamento desabilitado, a distribuição por categoria, o fluxo de caixa e as últimas transações. Com usuário sem dados, conferir os estados vazios.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/dashboard/page.tsx"
git commit -m "feat: monta a tela de Dashboard com agregações do mês"
```

---

## Task 12: Resumo do período e casca do Relatórios

**Files:**
- Create: `app/(app)/relatorios/PeriodSummary.tsx`, `app/(app)/relatorios/ReportsView.tsx`
- Modify: `app/(app)/relatorios/page.tsx`
- Test: `app/(app)/relatorios/ReportsView.test.tsx`

**Interfaces:**
- Consumes: `MonthlyPoint`, `WeeklyPoint`, `DailyPoint` de `@/lib/finance/series`; `CategoryComparison`, `CategoryEvolutionRow` de `@/lib/finance/categoryStats`; `ReportTransaction` de `@/lib/db/reports`
- Produces:
  - `interface ReportsData` — o pacote de dados que `page.tsx` entrega ao `ReportsView`
  - `<ReportsView data ... />` com os chips de período funcionando

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/relatorios/ReportsView.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { ThemeProvider } from '@/components/ui/ThemeProvider'
import { ReportsView } from './ReportsView'

vi.mock('@/app/(app)/actions', () => ({ sair: vi.fn() }))

function monthly(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    month: new Date(Date.UTC(2026, index, 1)),
    expenses: (index + 1) * 1_000,
  }))
}

function renderView(props: Partial<ComponentProps<typeof ReportsView>> = {}) {
  return render(
    <ThemeProvider>
      <ReportsView
        nomeUsuario="Rafael"
        email="rafael@exemplo.com"
        currency="BRL"
        monthLabels={monthly(12).map((_, i) => `m${i + 1}`)}
        monthlySeries={monthly(12)}
        weeklySeries={[{ label: 'S1', income: 10_000, expenses: 4_000, net: 6_000 }]}
        dailySeries={{ current: [{ day: 1, cumulative: 1_000 }], previous: [{ day: 1, cumulative: 500 }] }}
        categoryComparison={[]}
        categoryEvolution={[]}
        topExpenses={[]}
        categoryNames={{}}
        categoryColors={{}}
        summary={{ income: 50_000, expenses: 20_000, savings: 30_000, expensesDeltaPct: -10 }}
        monthTitle="julho"
        daysInMonth={31}
        {...props}
      />
    </ThemeProvider>,
  )
}

describe('ReportsView — resumo do período', () => {
  it('mostra os quatro indicadores', () => {
    renderView()

    expect(screen.getByText('Receita total')).toBeInTheDocument()
    expect(screen.getByText('Despesas totais')).toBeInTheDocument()
    expect(screen.getByText('Economia do período')).toBeInTheDocument()
    expect(screen.getByText('Vs. período anterior')).toBeInTheDocument()
  })

  it('formata os valores em moeda', () => {
    renderView()
    expect(screen.getByText('R$ 500,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 200,00')).toBeInTheDocument()
  })

  it('mostra travessão quando não há período anterior', () => {
    renderView({ summary: { income: 0, expenses: 0, savings: 0, expensesDeltaPct: null } })
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})

describe('ReportsView — chips de período', () => {
  it('começa em 6 meses', () => {
    renderView()
    expect(screen.getByRole('button', { name: '6 meses' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('troca a seleção ao clicar em 3 meses', () => {
    renderView()

    fireEvent.click(screen.getByRole('button', { name: '3 meses' }))

    expect(screen.getByRole('button', { name: '3 meses' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '6 meses' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('o chip muda quantos meses o gráfico de tendência desenha', () => {
    const { container } = renderView()
    const pointsWith6 = container.querySelector('polyline')!.getAttribute('points')!.split(' ').length

    fireEvent.click(screen.getByRole('button', { name: '12 meses' }))

    const pointsWith12 = container.querySelector('polyline')!.getAttribute('points')!.split(' ').length
    expect(pointsWith12).toBeGreaterThan(pointsWith6)
  })
})

describe('ReportsView — comparação com o mês anterior', () => {
  it('começa desligada', () => {
    const { container } = renderView()
    expect(container.querySelector('polyline[stroke-dasharray]')).not.toBeInTheDocument()
  })

  it('liga a série tracejada ao acionar o toggle', () => {
    const { container } = renderView()

    fireEvent.click(screen.getByRole('button', { name: 'Comparar com mês anterior' }))

    expect(container.querySelector('polyline[stroke-dasharray]')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- ReportsView`
Expected: FAIL — "Failed to resolve import './ReportsView'"

- [ ] **Step 3: Implementar `app/(app)/relatorios/PeriodSummary.tsx`**

```tsx
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'

export interface PeriodSummaryData {
  income: number
  expenses: number
  savings: number
  expensesDeltaPct: number | null
}

export function PeriodSummary({ summary, currency }: { summary: PeriodSummaryData; currency: Currency }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4.5">
      <Metric label="Receita total" value={formatMoney(summary.income, currency)} />
      <Metric label="Despesas totais" value={formatMoney(summary.expenses, currency)} />
      <Metric
        label="Economia do período"
        value={formatMoney(summary.savings, currency)}
        highlight={summary.savings >= 0 ? 'text-success' : 'text-danger'}
      />
      <Metric
        label="Vs. período anterior"
        value={summary.expensesDeltaPct === null ? '—' : `${summary.expensesDeltaPct > 0 ? '+' : ''}${summary.expensesDeltaPct}%`}
        highlight={
          summary.expensesDeltaPct === null || summary.expensesDeltaPct === 0
            ? undefined
            : summary.expensesDeltaPct > 0
              ? 'text-danger'
              : 'text-success'
        }
      />
    </div>
  )
}

function Metric({
  label,
  value,
  highlight,
}: {
  label: string
  value: string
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
    </Card>
  )
}
```

- [ ] **Step 4: Implementar `app/(app)/relatorios/ReportsView.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { Card, CardEyebrow, CardTitle } from '@/components/ui/Card'
import { AreaChart } from '@/components/charts/AreaChart'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { MonthlyPoint, WeeklyPoint, DailyPoint } from '@/lib/finance/series'
import type { CategoryComparison, CategoryEvolutionRow } from '@/lib/finance/categoryStats'
import type { ReportTransaction } from '@/lib/db/reports'
import { PeriodSummary, type PeriodSummaryData } from './PeriodSummary'

/** Alcances oferecidos pelos chips, em meses. */
const RANGES = [3, 6, 12] as const
const DEFAULT_RANGE = 6

/**
 * `weeklySeries`, `categoryComparison`, `categoryEvolution` e `topExpenses`
 * chegam já nesta task mas só passam a ser renderizados na Task 13 — o
 * `page.tsx` monta o pacote inteiro de uma vez para não precisar mudar duas
 * vezes.
 */
export interface ReportsViewProps {
  nomeUsuario: string
  email: string
  currency: Currency
  monthLabels: string[]
  monthlySeries: MonthlyPoint[]
  weeklySeries: WeeklyPoint[]
  dailySeries: { current: DailyPoint[]; previous: DailyPoint[] }
  categoryComparison: CategoryComparison[]
  categoryEvolution: CategoryEvolutionRow[]
  topExpenses: ReportTransaction[]
  categoryNames: Record<string, string>
  categoryColors: Record<string, string>
  summary: PeriodSummaryData
  monthTitle: string
  daysInMonth: number
}

const CHIP_BASE = 'rounded-full px-3.5 py-1.5 text-[12.5px] cursor-pointer transition-colors'
const CHIP_ACTIVE = 'bg-accent-soft font-semibold text-accent'
const CHIP_INACTIVE = 'bg-field text-ink-soft hover:text-ink'

/**
 * Client Component porque a tela tem estado de interface: os chips de
 * período e o toggle de comparação. Nenhum deles vai ao servidor — o
 * servidor já mandou a série de 12 meses e as duas séries diárias, e aqui
 * só se fatia e se liga a visibilidade.
 */
export function ReportsView(props: ReportsViewProps) {
  const [range, setRange] = useState<number>(DEFAULT_RANGE)
  const [comparing, setComparing] = useState(false)

  const trend = props.monthlySeries.slice(-range)
  const trendLabels = props.monthLabels.slice(-range)

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Relatórios"
        subtitulo="Explore seus dados financeiros em profundidade"
        nomeUsuario={props.nomeUsuario}
        email={props.email}
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>Resumo do período</CardEyebrow>
        <PeriodSummary summary={props.summary} currency={props.currency} />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardEyebrow>Comparação temporal</CardEyebrow>
          <div className="flex gap-1">
            {RANGES.map((months) => (
              <button
                key={months}
                type="button"
                aria-pressed={range === months}
                onClick={() => setRange(months)}
                className={`${CHIP_BASE} ${range === months ? CHIP_ACTIVE : CHIP_INACTIVE}`}
              >
                {months} meses
              </button>
            ))}
          </div>
        </div>

        <Card>
          <CardTitle>Total de despesas</CardTitle>
          <div className="mt-3.5">
            <AreaChart
              values={trend.map((point) => point.expenses)}
              formatValue={(value) => formatMoney(value, props.currency)}
              pointLabel={(index) => trendLabels[index] ?? ''}
              axisLabels={{
                left: trendLabels[0] ?? '',
                right: trendLabels[trendLabels.length - 1] ?? '',
              }}
              interactive
            />
          </div>
        </Card>
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Evolução diária do mês</CardEyebrow>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Gastos dia a dia — {props.monthTitle}</CardTitle>
            <button
              type="button"
              aria-pressed={comparing}
              onClick={() => setComparing((current) => !current)}
              className={`${CHIP_BASE} ${comparing ? CHIP_ACTIVE : CHIP_INACTIVE}`}
            >
              Comparar com mês anterior
            </button>
          </div>

          <div className="mt-3.5">
            <AreaChart
              values={props.dailySeries.current.map((point) => point.cumulative)}
              comparisonValues={
                comparing ? props.dailySeries.previous.map((point) => point.cumulative) : undefined
              }
              formatValue={(value) => formatMoney(value, props.currency)}
              pointLabel={(index) => `Dia ${index + 1}`}
              axisLabels={{ left: 'Dia 1', right: `Dia ${props.daysInMonth}` }}
              interactive
            />
          </div>
        </Card>
      </section>
    </div>
  )
}
```

- [ ] **Step 5: Implementar `app/(app)/relatorios/page.tsx`**

```tsx
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { listCategories } from '@/lib/db/categories'
import { findTransactionsInRange } from '@/lib/db/reports'
import { hojeLocal } from '@/lib/utils/hojeLocal'
import {
  startOfMonth,
  endOfMonth,
  previousMonth,
  lastNMonths,
  daysInMonth,
  monthLabel,
} from '@/lib/finance/period'
import { computeMonthlySeries, computeWeeklySeries, computeDailySeries } from '@/lib/finance/series'
import { compareCategories, computeCategoryEvolution } from '@/lib/finance/categoryStats'
import { topExpenses } from '@/lib/finance/topExpenses'
import { computeTotals } from '@/lib/finance/transactions'
import { ReportsView } from './ReportsView'

/** O chip mais largo é 12 meses; a janela carregada precisa cobri-lo. */
const WINDOW_MONTHS = 12

export default async function RelatoriosPage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = hojeLocal()
  const currentMonth = startOfMonth(today)
  const previousMonthDate = previousMonth(today)
  const months = lastNMonths(today, WINDOW_MONTHS)

  const [transactions, categories, profile] = await Promise.all([
    findTransactionsInRange(userId, months[0], endOfMonth(today)),
    listCategories(userId),
    getProfile(userId),
  ])

  const currentMonthTx = transactions.filter((t) => t.date >= currentMonth)
  const previousMonthTx = transactions.filter((t) => t.date >= previousMonthDate && t.date < currentMonth)

  const currentTotals = computeTotals(
    currentMonthTx.map((t) => ({ valor: t.amount, tipo: t.kind })),
  )
  const previousTotals = computeTotals(
    previousMonthTx.map((t) => ({ valor: t.amount, tipo: t.kind })),
  )

  return (
    <ReportsView
      nomeUsuario={profile!.nome}
      email={session.user!.email ?? ''}
      currency={profile!.moedaBase}
      monthLabels={months.map(monthLabel)}
      monthlySeries={computeMonthlySeries(transactions, months)}
      weeklySeries={computeWeeklySeries(currentMonthTx, currentMonth)}
      dailySeries={computeDailySeries(currentMonthTx, previousMonthTx, daysInMonth(today))}
      categoryComparison={compareCategories(currentMonthTx, previousMonthTx)}
      categoryEvolution={computeCategoryEvolution(currentMonthTx, previousMonthTx)}
      topExpenses={topExpenses(currentMonthTx, 5)}
      categoryNames={Object.fromEntries(categories.map((c) => [c.id, c.nome]))}
      categoryColors={Object.fromEntries(categories.map((c) => [c.id, c.cor]))}
      summary={{
        income: currentTotals.totalIn,
        expenses: currentTotals.totalOut,
        savings: currentTotals.net,
        expensesDeltaPct:
          previousTotals.totalOut === 0
            ? null
            : Math.round(
                ((currentTotals.totalOut - previousTotals.totalOut) / previousTotals.totalOut) *
                  100,
              ),
      }}
      monthTitle={new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(currentMonth)}
      daysInMonth={daysInMonth(today)}
    />
  )
}
```

- [ ] **Step 6: Rodar os testes**

Run: `npm test -- ReportsView`
Expected: PASS — todos os testes passando.

- [ ] **Step 7: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 8: Commit**

```bash
git add "app/(app)/relatorios/"
git commit -m "feat: adiciona resumo do período e gráficos de tendência do Relatórios"
```

---

## Task 13: Blocos restantes do Relatórios

**Files:**
- Create: `app/(app)/relatorios/CategorySpending.tsx`, `app/(app)/relatorios/CategoryEvolution.tsx`, `app/(app)/relatorios/IncomeVsExpense.tsx`, `app/(app)/relatorios/TopExpenses.tsx`
- Modify: `app/(app)/relatorios/ReportsView.tsx` (passa a renderizar os quatro)
- Test: `app/(app)/relatorios/CategoryEvolution.test.tsx`

**Interfaces:**
- Consumes: `CategoryComparison`, `CategoryEvolutionRow` de `@/lib/finance/categoryStats`; `WeeklyPoint` de `@/lib/finance/series`; `ReportTransaction` de `@/lib/db/reports`; `BarChart`
- Produces: `<CategorySpending />`, `<CategoryEvolution />`, `<IncomeVsExpense />`, `<TopExpenses />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/relatorios/CategoryEvolution.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CategoryEvolution } from './CategoryEvolution'
import { CategorySpending } from './CategorySpending'
import { TopExpenses } from './TopExpenses'

const NAMES = { 'cat-1': 'Alimentação' }
const COLORS = { 'cat-1': '#f00' }

describe('CategoryEvolution', () => {
  it('mostra o estado vazio sem linhas', () => {
    render(<CategoryEvolution rows={[]} categoryNames={{}} categoryColors={{}} currency="BRL" />)
    expect(screen.getByText('Sem dados neste período')).toBeInTheDocument()
  })

  it('mostra as colunas de mês passado, este mês e variação', () => {
    render(
      <CategoryEvolution
        rows={[{ categoryId: 'cat-1', previous: 8_000, current: 10_000, deltaPct: 25 }]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )

    expect(screen.getByText('R$ 80,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 100,00')).toBeInTheDocument()
    expect(screen.getByText('+25%')).toBeInTheDocument()
  })

  it('mostra travessão quando não havia gasto no mês anterior', () => {
    render(
      <CategoryEvolution
        rows={[{ categoryId: 'cat-1', previous: 0, current: 10_000, deltaPct: null }]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})

describe('CategorySpending', () => {
  it('mostra o estado vazio sem linhas', () => {
    render(<CategorySpending rows={[]} categoryNames={{}} categoryColors={{}} currency="BRL" />)
    expect(screen.getByText('Nenhuma despesa neste mês')).toBeInTheDocument()
  })

  it('lista categoria e valor', () => {
    render(
      <CategorySpending
        rows={[
          {
            categoryId: 'cat-1',
            amount: 10_000,
            previousAmount: 0,
            deltaPct: null,
            barPct: 100,
            previousMarkerPct: 0,
            needsAttention: false,
          },
        ]}
        categoryNames={NAMES}
        categoryColors={COLORS}
        currency="BRL"
      />,
    )

    expect(screen.getByText('Alimentação')).toBeInTheDocument()
    expect(screen.getByText('R$ 100,00')).toBeInTheDocument()
  })
})

describe('TopExpenses', () => {
  it('mostra o estado vazio sem transações', () => {
    render(<TopExpenses transactions={[]} currency="BRL" />)
    expect(screen.getByText('Nenhuma despesa neste mês')).toBeInTheDocument()
  })

  it('lista descrição e valor da despesa', () => {
    render(
      <TopExpenses
        currency="BRL"
        transactions={[
          {
            id: 't1',
            date: new Date('2026-07-20T00:00:00Z'),
            amount: 25_000,
            kind: 'DESPESA',
            categoryId: 'cat-1',
            description: 'Passagem aérea',
            categoryName: 'Lazer',
            categoryColor: '#0f0',
            accountName: 'Conta corrente',
          },
        ]}
      />,
    )

    expect(screen.getByText('Passagem aérea')).toBeInTheDocument()
    expect(screen.getByText('R$ 250,00')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- CategoryEvolution`
Expected: FAIL — "Failed to resolve import './CategoryEvolution'"

- [ ] **Step 3: Implementar os quatro componentes**

Criar `app/(app)/relatorios/CategorySpending.tsx`:

```tsx
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CategoryComparison } from '@/lib/finance/categoryStats'

/**
 * Versão simples da distribuição por categoria: sem marcador do mês anterior
 * e sem tag de atenção. O Relatórios já tem a tabela de evolução ao lado
 * para a comparação, então repetir os dois aqui seria ruído.
 */
export function CategorySpending({
  rows,
  categoryNames,
  categoryColors,
  currency,
}: {
  rows: CategoryComparison[]
  categoryNames: Record<string, string>
  categoryColors: Record<string, string>
  currency: Currency
}) {
  if (rows.length === 0) {
    return (
      <Card>
        <div className="py-6 text-center text-[13px] text-ink-soft">Nenhuma despesa neste mês</div>
      </Card>
    )
  }

  return (
    <Card>
      <div className="flex flex-col gap-3.5">
        {rows.map((row) => (
          <div key={row.categoryId}>
            <div className="mb-1.5 flex items-center gap-2">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: categoryColors[row.categoryId] ?? 'var(--color-accent)' }}
              />
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">
                {categoryNames[row.categoryId] ?? 'Sem categoria'}
              </span>
              <span className="text-[12.5px] font-semibold text-ink tabular-nums">
                {formatMoney(row.amount, currency)}
              </span>
            </div>
            <div className="h-2 rounded-sm bg-field">
              <div
                className="h-full rounded-sm"
                style={{
                  width: `${row.barPct}%`,
                  background: categoryColors[row.categoryId] ?? 'var(--color-accent)',
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}
```

Criar `app/(app)/relatorios/CategoryEvolution.tsx`:

```tsx
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CategoryEvolutionRow } from '@/lib/finance/categoryStats'

export function CategoryEvolution({
  rows,
  categoryNames,
  categoryColors,
  currency,
}: {
  rows: CategoryEvolutionRow[]
  categoryNames: Record<string, string>
  categoryColors: Record<string, string>
  currency: Currency
}) {
  if (rows.length === 0) {
    return (
      <Card>
        <div className="py-6 text-center text-[13px] text-ink-soft">Sem dados neste período</div>
      </Card>
    )
  }

  return (
    <Card>
      <div className="flex gap-3 border-b border-line pb-2 text-[11px] font-semibold tracking-[0.04em] text-ink-soft uppercase">
        <div className="flex-[1.3]">Categoria</div>
        <div className="w-20 text-right">Mês passado</div>
        <div className="w-20 text-right">Este mês</div>
        <div className="w-12.5 text-right">Var.</div>
      </div>

      {rows.map((row) => (
        <div key={row.categoryId} className="flex items-center gap-3 border-b border-line py-2.25 last:border-b-0">
          <div className="flex min-w-0 flex-[1.3] items-center gap-1.75">
            <span
              className="size-1.75 shrink-0 rounded-full"
              style={{ background: categoryColors[row.categoryId] ?? 'var(--color-accent)' }}
            />
            <span className="truncate text-[12.5px] text-ink">
              {categoryNames[row.categoryId] ?? 'Sem categoria'}
            </span>
          </div>
          <div className="w-20 text-right text-[12px] text-ink-soft tabular-nums">
            {formatMoney(row.previous, currency)}
          </div>
          <div className="w-20 text-right text-[12.5px] font-semibold text-ink tabular-nums">
            {formatMoney(row.current, currency)}
          </div>
          <div
            className={`w-12.5 text-right text-[11.5px] font-semibold ${
              row.deltaPct === null
                ? 'text-ink-faint'
                : row.deltaPct > 0
                  ? 'text-danger'
                  : 'text-success'
            }`}
          >
            {row.deltaPct === null ? '—' : `${row.deltaPct > 0 ? '+' : ''}${row.deltaPct}%`}
          </div>
        </div>
      ))}
    </Card>
  )
}
```

Criar `app/(app)/relatorios/IncomeVsExpense.tsx`:

```tsx
import { Card } from '@/components/ui/Card'
import { BarChart } from '@/components/charts/BarChart'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { WeeklyPoint } from '@/lib/finance/series'

export function IncomeVsExpense({ weeks, currency }: { weeks: WeeklyPoint[]; currency: Currency }) {
  return (
    <Card>
      <div className="mb-3.5 flex items-center gap-3.5 text-[12px] text-ink-soft">
        <span className="flex items-center gap-1.5">
          <span className="size-2.25 rounded-xs bg-success" />
          Receitas
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.25 rounded-xs bg-danger" />
          Despesas
        </span>
      </div>

      <BarChart series={weeks} formatValue={(value) => formatMoney(value, currency)} />
    </Card>
  )
}
```

Criar `app/(app)/relatorios/TopExpenses.tsx`:

```tsx
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { ReportTransaction } from '@/lib/db/reports'

export function TopExpenses({
  transactions,
  currency,
}: {
  transactions: ReportTransaction[]
  currency: Currency
}) {
  if (transactions.length === 0) {
    return (
      <Card>
        <div className="py-6 text-center text-[13px] text-ink-soft">Nenhuma despesa neste mês</div>
      </Card>
    )
  }

  return (
    <Card>
      {transactions.map((transaction) => (
        <div
          key={transaction.id}
          className="flex items-center gap-2.75 border-b border-line py-2.5 last:border-b-0"
        >
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ background: transaction.categoryColor ?? 'var(--color-ink-faint)' }}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-ink">{transaction.description}</div>
            <div className="mt-0.25 text-[11.5px] text-ink-soft">
              {transaction.categoryName ?? 'Sem categoria'} ·{' '}
              {new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(
                transaction.date,
              )}
            </div>
          </div>
          <div className="text-[13px] font-semibold text-ink tabular-nums">
            {formatMoney(transaction.amount, currency)}
          </div>
        </div>
      ))}
    </Card>
  )
}
```

- [ ] **Step 4: Renderizar os quatro no `ReportsView`**

Em `app/(app)/relatorios/ReportsView.tsx`, adicionar os imports:

```tsx
import { CategorySpending } from './CategorySpending'
import { CategoryEvolution } from './CategoryEvolution'
import { IncomeVsExpense } from './IncomeVsExpense'
import { TopExpenses } from './TopExpenses'
```

E, logo antes do `</div>` que fecha o componente (depois da seção "Evolução diária do mês"), inserir:

```tsx
      <div className="grid grid-cols-1 gap-4.5 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-3">
          <CardEyebrow>Gastos por categoria</CardEyebrow>
          <CategorySpending
            rows={props.categoryComparison}
            categoryNames={props.categoryNames}
            categoryColors={props.categoryColors}
            currency={props.currency}
          />
        </section>

        <section className="flex min-w-0 flex-col gap-3">
          <CardEyebrow>Evolução por categoria</CardEyebrow>
          <CategoryEvolution
            rows={props.categoryEvolution}
            categoryNames={props.categoryNames}
            categoryColors={props.categoryColors}
            currency={props.currency}
          />
        </section>
      </div>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Receita x Despesa</CardEyebrow>
        <IncomeVsExpense weeks={props.weeklySeries} currency={props.currency} />
      </section>

      <section className="flex flex-col gap-3 pb-2.5">
        <CardEyebrow>Maiores gastos</CardEyebrow>
        <TopExpenses transactions={props.topExpenses} currency={props.currency} />
      </section>
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- CategoryEvolution ReportsView`
Expected: PASS — todos os testes passando.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/relatorios/"
git commit -m "feat: adiciona blocos de categoria, receita x despesa e maiores gastos"
```

---

## Task 14: Exportação CSV

**Files:**
- Create: `app/api/relatorios/export/route.ts`, `app/(app)/relatorios/ExportCard.tsx`
- Modify: `app/(app)/relatorios/ReportsView.tsx` (renderiza o card)
- Test: `app/(app)/relatorios/ExportCard.test.tsx`

**Interfaces:**
- Consumes: `auth` de `@/lib/auth`; `findTransactionsInRange` de `@/lib/db/reports`; `serializeTransactionsCsv` de `@/lib/finance/csv`; `startOfMonth`, `endOfMonth` de `@/lib/finance/period`
- Produces: `GET /api/relatorios/export` devolvendo `text/csv`; `<ExportCard />`

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/(app)/relatorios/ExportCard.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ExportCard } from './ExportCard'

describe('ExportCard', () => {
  it('oferece o download do CSV apontando para o endpoint', () => {
    render(<ExportCard />)

    const link = screen.getByRole('link', { name: 'Exportar CSV' })
    expect(link).toHaveAttribute('href', '/api/relatorios/export')
  })

  it('mostra o botão de PDF desabilitado, com aviso de em breve', () => {
    render(<ExportCard />)

    const pdf = screen.getByRole('button', { name: /Exportar PDF/ })
    expect(pdf).toBeDisabled()
    // Regex porque o texto renderizado é "(em breve)", entre parênteses.
    expect(screen.getByText(/em breve/)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `npm test -- ExportCard`
Expected: FAIL — "Failed to resolve import './ExportCard'"

- [ ] **Step 3: Implementar `app/(app)/relatorios/ExportCard.tsx`**

```tsx
import { Card } from '@/components/ui/Card'

const BUTTON =
  'block rounded-control border border-line px-4 py-2.5 text-center text-[12.5px] font-semibold transition-colors'

/**
 * O CSV é um link, não um botão com fetch: o navegador cuida do download a
 * partir do Content-Disposition do Route Handler, sem precisar de estado de
 * carregamento nem de Blob no cliente.
 */
export function ExportCard() {
  return (
    <Card>
      <div className="mb-2.5 text-[12px] text-ink-soft">Exporte os dados deste período</div>

      <div className="flex flex-col gap-2.5">
        <a href="/api/relatorios/export" className={`${BUTTON} text-ink hover:bg-tab-idle`}>
          Exportar CSV
        </a>

        <button
          type="button"
          disabled
          className={`${BUTTON} cursor-not-allowed text-ink-faint opacity-60`}
        >
          Exportar PDF <span className="font-normal">(em breve)</span>
        </button>
      </div>
    </Card>
  )
}
```

- [ ] **Step 4: Implementar `app/api/relatorios/export/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { findTransactionsInRange } from '@/lib/db/reports'
import { serializeTransactionsCsv } from '@/lib/finance/csv'
import { startOfMonth, endOfMonth } from '@/lib/finance/period'
import { hojeLocal } from '@/lib/utils/hojeLocal'

/** Byte order mark UTF-8. Ver o comentário na resposta, abaixo. */
const BOM = '\uFEFF'

/**
 * Route Handler, e não Server Action, porque o resultado é um arquivo para
 * download — espelha o upload da Importação: entra por Route Handler, sai
 * por Route Handler.
 *
 * O recorte é o mês corrente, o mesmo do resto da tela (decisão 3 da spec).
 */
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Sessão expirada.' }, { status: 401 })
  }

  const today = hojeLocal()
  const transactions = await findTransactionsInRange(
    session.user.id,
    startOfMonth(today),
    endOfMonth(today),
  )

  const csv = serializeTransactionsCsv(
    transactions.map((transaction) => ({
      date: transaction.date,
      amount: transaction.amount,
      kind: transaction.kind,
      description: transaction.description,
      categoryName: transaction.categoryName,
      accountName: transaction.accountName,
    })),
  )

  const fileName = `transacoes-${today.toISOString().slice(0, 7)}.csv`

  // Mês sem transações devolve 200 com só o cabeçalho, não 204: o navegador
  // ainda baixa um arquivo válido, e o usuário entende que não há dados em
  // vez de achar que o botão quebrou.
  //
  // O BOM é o que faz o Excel abrir "Descrição" e "Alimentação" com a
  // acentuação certa; sem ele o Excel assume a codificação local do sistema.
  // Fica aqui, e não em serializeTransactionsCsv, para a função pura
  // continuar devolvendo CSV limpo e testável.
  return new NextResponse(`${BOM}${csv}`, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    },
  })
}
```

- [ ] **Step 5: Renderizar o card no `ReportsView`**

Em `app/(app)/relatorios/ReportsView.tsx`, adicionar o import:

```tsx
import { ExportCard } from './ExportCard'
```

E trocar a última seção ("Maiores gastos") por um grid de duas colunas que acomoda os dois blocos, como no design:

```tsx
      <div className="grid grid-cols-1 gap-4.5 pb-2.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="flex min-w-0 flex-col gap-3">
          <CardEyebrow>Maiores gastos</CardEyebrow>
          <TopExpenses transactions={props.topExpenses} currency={props.currency} />
        </section>

        <section className="flex min-w-0 flex-col gap-3">
          <CardEyebrow>Exportação</CardEyebrow>
          <ExportCard />
        </section>
      </div>
```

- [ ] **Step 6: Rodar os testes**

Run: `npm test -- ExportCard ReportsView`
Expected: PASS — todos os testes passando.

- [ ] **Step 7: Verificar tipos e a suíte inteira**

Run: `npm run typecheck && npm test`
Expected: sem erros de tipo; todos os testes passando.

- [ ] **Step 8: Commit**

```bash
git add "app/api/relatorios/export/route.ts" "app/(app)/relatorios/"
git commit -m "feat: adiciona exportação CSV do mês corrente"
```

---

## Task 15: E2E do Dashboard e do Relatórios

**Files:**
- Create: `e2e/dashboard-relatorios.spec.ts`

**Interfaces:**
- Consumes: as rotas `/dashboard` e `/relatorios`; o endpoint `/api/relatorios/export`
- Produces: nada (teste de ponta a ponta)

- [ ] **Step 1: Escrever o teste E2E**

Criar `e2e/dashboard-relatorios.spec.ts`:

```ts
import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// Mesma URL do banco de teste de playwright.config.ts. O processo do runner
// é separado do dev server, então a conexão é montada direto.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function uniqueEmail() {
  return `teste-relatorios-${Date.now()}@exemplo.com`
}

async function signUpAndOnboard(page: Page, email: string) {
  await page.goto('/login')
  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.getByPlaceholder('seu@email.com').fill(email)
  await page.getByPlaceholder('Senha').fill('senha-de-teste-123')
  await page.getByRole('button', { name: 'Criar conta grátis' }).click()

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

/**
 * Semeia conta e transações no mês corrente. As datas são construídas a
 * partir de "hoje" para o teste não quebrar na virada do mês.
 */
async function seedData(email: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } })

  const account = await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      instituicao: 'Nubank',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      saldoAtual: 250_000,
    },
  })

  const category = await prisma.category.findFirstOrThrow({
    where: { userId: user.id, nome: 'Alimentação' },
  })

  const today = new Date()
  const dayOfMonth = (day: number) =>
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), day))

  await prisma.transaction.createMany({
    data: [
      {
        userId: user.id,
        data: dayOfMonth(2),
        valor: 400_000,
        descricao: 'Salário',
        tipo: 'RECEITA',
        accountId: account.id,
      },
      {
        userId: user.id,
        data: dayOfMonth(3),
        valor: 25_000,
        descricao: 'Supermercado grande',
        tipo: 'DESPESA',
        accountId: account.id,
        categoryId: category.id,
      },
      {
        userId: user.id,
        data: dayOfMonth(5),
        valor: 8_000,
        descricao: 'Padaria',
        tipo: 'DESPESA',
        accountId: account.id,
        categoryId: category.id,
      },
      // Não confirmada: não pode aparecer em nenhum número da tela.
      {
        userId: user.id,
        data: dayOfMonth(6),
        valor: 900_000,
        descricao: 'Importada sem revisar',
        tipo: 'DESPESA',
        status: 'PENDENTE_REVISAO',
        accountId: account.id,
      },
    ],
  })
}

test('dashboard mostra patrimônio, categorias e últimas transações', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)
  await seedData(email)

  await page.goto('/dashboard')

  await expect(page.getByText('Patrimônio total')).toBeVisible()
  await expect(page.getByText('R$ 2.500,00').first()).toBeVisible()

  await expect(page.getByText('Distribuição por categoria')).toBeVisible()
  await expect(page.getByText('Alimentação')).toBeVisible()

  await expect(page.getByText('Supermercado grande')).toBeVisible()

  // Linha PENDENTE_REVISAO não entra em nenhuma agregação nem na listagem.
  await expect(page.getByText('Importada sem revisar')).toHaveCount(0)
})

test('dashboard mostra o card de orçamento desabilitado', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  await page.goto('/dashboard')

  await expect(page.getByText('Orçamento do mês')).toBeVisible()
  await expect(page.getByText('em breve').first()).toBeVisible()
})

test('relatórios troca o alcance do gráfico pelos chips', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)
  await seedData(email)

  await page.goto('/relatorios')

  await expect(page.getByText('Resumo do período')).toBeVisible()
  await expect(page.getByRole('button', { name: '6 meses' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await page.getByRole('button', { name: '12 meses' }).click()

  await expect(page.getByRole('button', { name: '12 meses' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('button', { name: '6 meses' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

test('relatórios liga a comparação com o mês anterior', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)
  await seedData(email)

  await page.goto('/relatorios')

  const toggle = page.getByRole('button', { name: 'Comparar com mês anterior' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')

  await toggle.click()

  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
})

test('exportar CSV baixa um arquivo com as transações do mês', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)
  await seedData(email)

  await page.goto('/relatorios')

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Exportar CSV' }).click(),
  ])

  expect(download.suggestedFilename()).toMatch(/^transacoes-\d{4}-\d{2}\.csv$/)

  const stream = await download.createReadStream()
  const content = (await stream.toArray()).map((chunk) => chunk.toString()).join('')

  expect(content).toContain('Data,Valor,Descrição,Categoria,Conta')
  expect(content).toContain('Supermercado grande')
  expect(content).not.toContain('Importada sem revisar')
})
```

- [ ] **Step 2: Rodar o E2E**

Pré-requisito: banco de teste rodando (`docker compose up -d`) com as migrações aplicadas.

Run: `npx playwright test e2e/dashboard-relatorios.spec.ts`
Expected: PASS — 5 testes passando.

- [ ] **Step 3: Rodar a suíte inteira**

Run: `npm run typecheck && npm test && npx playwright test`
Expected: typecheck limpo; todos os testes unitários e E2E passando.

- [ ] **Step 4: Rodar o lint**

Run: `npm run lint`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add e2e/dashboard-relatorios.spec.ts
git commit -m "test: adiciona E2E do Dashboard e do Relatórios"
```

---

## Verificação final

Antes de considerar o sub-projeto pronto:

- [ ] `npm run typecheck` — sem erros
- [ ] `npm test` — todos os testes passando
- [ ] `npx playwright test` — todos os E2E passando
- [ ] `npm run lint` — sem erros
- [ ] `npm run build` — build de produção conclui
- [ ] Abrir `/dashboard` e `/relatorios` com um usuário **sem nenhum dado** e conferir que todos os estados vazios aparecem, sem eixo quebrado nem `NaN` no SVG
- [ ] Conferir as duas telas em tema claro e escuro
