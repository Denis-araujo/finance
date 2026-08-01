# Metas e planejamento (Sub-projeto 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar `/metas` — hoje `<EmConstrucao />` — na tela do `Dashboard v2`: metas com acumulado, progresso, previsão e status; evolução do total guardado em 6 meses; próximas conquistas; e limites por categoria, que também ligam o card "Orçamento do mês" do Dashboard.

**Architecture:** Um ledger novo (`GoalContribution`) alimenta `Goal.valorAtual`, mantido atomicamente no mesmo `$transaction` do insert. Funções puras em `lib/finance/` calculam progresso, ritmo, previsão, status, série de 6 meses e uso de orçamento; `lib/db/` é o único ponto de Prisma. A tela é Server Component, com três Client Components (os modais) chamando Server Actions.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript strict, Prisma 7, Zod 4, Vitest + Testing Library, Playwright. Nenhuma dependência nova.

## Global Constraints

- **Uma única mudança de schema:** o modelo `GoalContribution` e o lado inverso da relação em `Goal`. `Budget` e `Goal` não mudam em mais nada.
- **Idioma:** português apenas no que o usuário lê (interface, rótulos, rotas). Funções, tipos, variáveis, parâmetros e nomes de arquivo em inglês. Comentários em português. Campos do schema Prisma (`nome`, `valor`, `valorAlvo`, `valorAtual`, `mesReferencia`…) permanecem em português — são o schema.
- Valores monetários são inteiros em centavos (`Int`), nunca ponto flutuante.
- `Transaction.valor` é sempre positivo; o sinal vem de `tipo`.
- Toda fronteira de data usa **getters UTC** (`getUTCDate`, `getUTCMonth`, `getUTCFullYear`, `Date.UTC`) ou os helpers de `lib/finance/period.ts`. "Hoje" vem de `todayLocal()` e é **passado como parâmetro** — nenhuma função pura lê o relógio.
- `lib/finance/` não importa React nem Prisma.
- Componentes nunca chamam Prisma direto. Passam por `lib/db/`.
- Checagem de posse por `userId` mora em `lib/db/`, junto da query.
- TypeScript `strict`. Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- Funções puras são **totais**: nunca lançam; entrada vazia devolve estrutura zerada; divisão por zero devolve 0.
- Nenhuma dependência nova no `package.json`.

Spec completa em `docs/superpowers/specs/2026-07-31-metas-planejamento-design.md`.

---

## Estrutura de arquivos

```
prisma/
  schema.prisma          (modificar) + model GoalContribution

lib/finance/
  goals.ts               goals.test.ts          progresso, ritmo, previsão, status, KPIs
  goalSeries.ts          goalSeries.test.ts     série acumulada de 6 meses
  budgets.ts             budgets.test.ts        gasto vs. limite

lib/db/
  goals.ts               goals.test.ts          (integração)
  budgets.ts             budgets.test.ts        (integração)

app/(app)/metas/
  page.tsx               MetasView.tsx          GoalsSummary.tsx
  GoalItem.tsx           GoalsEvolution.tsx     UpcomingAchievements.tsx
  CategoryLimits.tsx     EchoRecommendations.tsx
  NewGoalModal.tsx       ContributionModal.tsx  BudgetLimitModal.tsx
  goalColors.ts          actions.ts
  (+ .test.tsx dos componentes com lógica)

app/(app)/dashboard/
  BudgetCard.tsx         (modificar) deixa de ser placeholder
  page.tsx               (modificar) carrega limites e passa props

e2e/
  metas.spec.ts
```

---

## Task 1: Migration do ledger de aportes

**Files:**
- Modify: `prisma/schema.prisma` (após o `model Goal`)
- Create: `prisma/migrations/<timestamp>_goal_contributions/migration.sql` (gerado pelo Prisma)
- Test: `lib/db/goals.test.ts` (só o caso de cascade nesta task)

**Interfaces:**
- Consumes: nada
- Produces: modelo Prisma `GoalContribution { id, goalId, valor, data, criadoEm }` e a relação `Goal.contributions`

- [ ] **Step 1: Acrescentar o modelo ao schema**

Em `prisma/schema.prisma`, adicionar o campo de relação no `model Goal` existente:

```prisma
model Goal {
  id         String    @id @default(cuid())
  userId     String
  nome       String
  icone      String?
  valorAlvo  Int       // centavos
  valorAtual Int       @default(0)
  prazo      DateTime?
  concluida  Boolean   @default(false)
  criadoEm   DateTime  @default(now())

  user          User               @relation(fields: [userId], references: [id], onDelete: Cascade)
  contributions GoalContribution[]

  @@index([userId])
}
```

E o modelo novo logo abaixo dele:

```prisma
/// Ledger de aportes. `Goal.valorAtual` continua sendo o campo mantido — o
/// ledger existe para dar ritmo mensal e histórico, não para ser somado a
/// cada leitura (ver spec, decisão 2).
model GoalContribution {
  id       String   @id @default(cuid())
  goalId   String
  valor    Int      // centavos, sempre positivo
  data     DateTime
  criadoEm DateTime @default(now())

  goal Goal @relation(fields: [goalId], references: [id], onDelete: Cascade)

  @@index([goalId])
}
```

- [ ] **Step 2: Gerar e aplicar a migration**

Run: `npm run db:migrate -- --name goal_contributions`
Expected: cria `prisma/migrations/<timestamp>_goal_contributions/` e aplica no banco `echo`.

- [ ] **Step 3: Aplicar a migration no banco de teste**

Run:

```bash
DATABASE_URL="postgresql://echo:echo_local@localhost:5432/echo_test?schema=public" npx prisma migrate deploy
```

Expected: "All migrations have been successfully applied."

- [ ] **Step 4: Escrever o teste de integração que falha**

Criar `lib/db/goals.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/creditCards.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('GoalContribution (integração)', () => {
  let userId: string

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { email: `goal-schema-${Date.now()}@exemplo.com` },
    })
    userId = user.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.$disconnect()
  })

  it('apaga os aportes junto com a meta', async () => {
    const goal = await prisma.goal.create({
      data: { userId, nome: 'Reserva', valorAlvo: 6_000_000 },
    })
    await prisma.goalContribution.create({
      data: { goalId: goal.id, valor: 50_000, data: new Date('2026-07-01T00:00:00Z') },
    })

    expect(await prisma.goalContribution.count({ where: { goalId: goal.id } })).toBe(1)

    await prisma.goal.delete({ where: { id: goal.id } })

    expect(await prisma.goalContribution.count({ where: { goalId: goal.id } })).toBe(0)
  })
})
```

- [ ] **Step 5: Rodar o teste**

Run: `npm test -- db/goals`
Expected: PASS (o modelo e o cascade já existem depois dos steps 1–3).

- [ ] **Step 6: Confirmar que o client foi regenerado e o projeto compila**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations lib/db/goals.test.ts
git commit -m "feat: adiciona o ledger de aportes de meta (GoalContribution)"
```

---

## Task 2: Progresso, ritmo, previsão e status da meta

**Files:**
- Create: `lib/finance/goals.ts`
- Test: `lib/finance/goals.test.ts`

**Interfaces:**
- Consumes: `startOfMonth`, `lastNMonths` de `lib/finance/period.ts`
- Produces:
  - `interface GoalInput { id: string; name: string; targetAmount: number; currentAmount: number; deadline: Date | null; completed: boolean; createdAt: Date }`
  - `interface ContributionInput { goalId: string; amount: number; date: Date }`
  - `type GoalStatus = 'concluida' | 'adiantada' | 'noRitmo' | 'atrasada' | 'semRitmo' | 'emAndamento'`
  - `interface GoalProgress { goalId: string; pct: number; remaining: number; monthlyPace: number; forecast: Date | null; status: GoalStatus }`
  - `computeGoalProgress(goal: GoalInput, contributions: ContributionInput[], today: Date): GoalProgress`

**Precedência do status.** A tabela da spec (decisão 5) lista "sem prazo" antes de "ritmo 0", mas a seção 7 exige que meta sem nenhum aporte mostre "sem ritmo" — e uma meta pode ser as duas coisas. `semRitmo` é avaliado **antes** de `emAndamento`: é a informação mais acionável das duas, e é a que a seção 7 pede.

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/goals.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { computeGoalProgress, type ContributionInput, type GoalInput } from './goals'

const TODAY = new Date('2026-07-15T00:00:00Z')

function goal(overrides: Partial<GoalInput> = {}): GoalInput {
  return {
    id: overrides.id ?? 'goal-1',
    name: overrides.name ?? 'Reserva de emergência',
    targetAmount: overrides.targetAmount ?? 100_000,
    currentAmount: overrides.currentAmount ?? 40_000,
    deadline: overrides.deadline ?? null,
    completed: overrides.completed ?? false,
    createdAt: overrides.createdAt ?? new Date('2026-01-10T00:00:00Z'),
  }
}

function contribution(date: string, amount: number, goalId = 'goal-1'): ContributionInput {
  return { goalId, amount, date: new Date(`${date}T00:00:00Z`) }
}

describe('computeGoalProgress — progresso', () => {
  it('calcula percentual e valor faltante', () => {
    const progress = computeGoalProgress(goal(), [], TODAY)

    expect(progress.pct).toBe(40)
    expect(progress.remaining).toBe(60_000)
  })

  it('não divide por zero quando o alvo é zero', () => {
    const progress = computeGoalProgress(goal({ targetAmount: 0, currentAmount: 0 }), [], TODAY)

    expect(progress.pct).toBe(0)
  })

  it('limita o percentual a 100 quando o acumulado passa do alvo', () => {
    const progress = computeGoalProgress(
      goal({ targetAmount: 100_000, currentAmount: 130_000 }),
      [],
      TODAY,
    )

    expect(progress.pct).toBe(100)
    expect(progress.remaining).toBe(0)
  })
})

describe('computeGoalProgress — ritmo', () => {
  it('faz a média dos 3 meses completos anteriores', () => {
    // Para julho, os 3 meses completos anteriores são abril, maio e junho —
    // os três entram na soma. Julho, pela metade, fica de fora.
    const progress = computeGoalProgress(
      goal(),
      [
        contribution('2026-04-20', 30_000),
        contribution('2026-05-10', 30_000),
        contribution('2026-06-10', 60_000),
      ],
      TODAY,
    )

    // (30.000 + 30.000 + 60.000) / 3 meses = 40.000
    expect(progress.monthlyPace).toBe(40_000)
  })

  it('ignora os aportes do mês corrente, que ainda está pela metade', () => {
    const progress = computeGoalProgress(goal(), [contribution('2026-07-02', 90_000)], TODAY)

    expect(progress.monthlyPace).toBe(0)
  })

  it('ignora aportes de outra meta', () => {
    const progress = computeGoalProgress(
      goal(),
      [contribution('2026-06-10', 60_000, 'goal-2')],
      TODAY,
    )

    expect(progress.monthlyPace).toBe(0)
  })

  it('meta criada há um mês divide por 1, não por 3', () => {
    const progress = computeGoalProgress(
      goal({ createdAt: new Date('2026-06-05T00:00:00Z') }),
      [contribution('2026-06-20', 30_000)],
      TODAY,
    )

    expect(progress.monthlyPace).toBe(30_000)
  })

  it('meta criada no próprio mês corrente tem divisor 1 e ritmo zero', () => {
    const progress = computeGoalProgress(
      goal({ createdAt: new Date('2026-07-01T00:00:00Z'), currentAmount: 0 }),
      [contribution('2026-07-10', 50_000)],
      TODAY,
    )

    expect(progress.monthlyPace).toBe(0)
  })
})

describe('computeGoalProgress — previsão', () => {
  it('projeta o mês de conclusão a partir do ritmo', () => {
    // Faltam 60.000 com ritmo de 30.000/mês: 2 meses a partir de julho.
    const progress = computeGoalProgress(
      goal(),
      [contribution('2026-05-10', 30_000), contribution('2026-06-10', 60_000)],
      TODAY,
    )

    expect(progress.forecast).toEqual(new Date('2026-09-01T00:00:00Z'))
  })

  it('arredonda para cima o mês quebrado', () => {
    // Faltam 60.000 com ritmo de 25.000/mês: 2,4 meses viram 3.
    const progress = computeGoalProgress(
      goal(),
      [contribution('2026-04-10', 25_000), contribution('2026-05-10', 25_000), contribution('2026-06-10', 25_000)],
      TODAY,
    )

    expect(progress.monthlyPace).toBe(25_000)
    expect(progress.forecast).toEqual(new Date('2026-10-01T00:00:00Z'))
  })

  it('atravessa a virada de ano', () => {
    const progress = computeGoalProgress(
      goal({ currentAmount: 10_000 }),
      [contribution('2026-06-10', 45_000)],
      TODAY,
    )

    // Faltam 90.000 com ritmo de 15.000/mês: 6 meses a partir de julho.
    expect(progress.forecast).toEqual(new Date('2027-01-01T00:00:00Z'))
  })

  it('não inventa data quando o ritmo é zero', () => {
    const progress = computeGoalProgress(goal(), [], TODAY)

    expect(progress.forecast).toBeNull()
  })

  it('meta já atingida tem previsão no mês corrente', () => {
    const progress = computeGoalProgress(goal({ currentAmount: 100_000 }), [], TODAY)

    expect(progress.forecast).toEqual(new Date('2026-07-01T00:00:00Z'))
  })
})

describe('computeGoalProgress — status', () => {
  it('marca como concluída a meta com a flag ligada', () => {
    expect(computeGoalProgress(goal({ completed: true }), [], TODAY).status).toBe('concluida')
  })

  it('marca como concluída a meta que atingiu o alvo sem a flag', () => {
    expect(computeGoalProgress(goal({ currentAmount: 100_000 }), [], TODAY).status).toBe('concluida')
  })

  it('marca como sem ritmo a meta sem aportes', () => {
    expect(computeGoalProgress(goal(), [], TODAY).status).toBe('semRitmo')
  })

  it('marca como em andamento a meta com ritmo e sem prazo', () => {
    const progress = computeGoalProgress(goal(), [contribution('2026-06-10', 90_000)], TODAY)

    expect(progress.status).toBe('emAndamento')
  })

  it('marca como adiantada quando a previsão vem antes do mês do prazo', () => {
    const progress = computeGoalProgress(
      goal({ deadline: new Date('2026-12-01T00:00:00Z') }),
      [contribution('2026-06-10', 90_000)],
      TODAY,
    )

    // Faltam 60.000 com ritmo de 30.000/mês: previsão em setembro.
    expect(progress.status).toBe('adiantada')
  })

  it('marca como no ritmo quando previsão e prazo caem no mesmo mês', () => {
    const progress = computeGoalProgress(
      goal({ deadline: new Date('2026-09-20T00:00:00Z') }),
      [contribution('2026-06-10', 90_000)],
      TODAY,
    )

    expect(progress.status).toBe('noRitmo')
  })

  it('marca como atrasada quando a previsão passa do prazo', () => {
    const progress = computeGoalProgress(
      goal({ deadline: new Date('2026-08-31T00:00:00Z') }),
      [contribution('2026-06-10', 90_000)],
      TODAY,
    )

    expect(progress.status).toBe('atrasada')
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- finance/goals`
Expected: FAIL — "Failed to resolve import './goals'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `lib/finance/goals.ts`:

```ts
import { startOfMonth } from './period'

export interface GoalInput {
  id: string
  name: string
  targetAmount: number
  currentAmount: number
  /** Ausente quando a meta não tem prazo. */
  deadline: Date | null
  completed: boolean
  createdAt: Date
}

export interface ContributionInput {
  goalId: string
  amount: number
  date: Date
}

export type GoalStatus =
  | 'concluida'
  | 'adiantada'
  | 'noRitmo'
  | 'atrasada'
  | 'semRitmo'
  | 'emAndamento'

export interface GoalProgress {
  goalId: string
  /** 0–100, limitado nas duas pontas. */
  pct: number
  remaining: number
  /** Média mensal dos meses completos anteriores. */
  monthlyPace: number
  /** Primeiro dia do mês previsto; null quando o ritmo é 0. */
  forecast: Date | null
  status: GoalStatus
}

/**
 * Janela do ritmo. Três meses reage a uma mudança de comportamento sem que
 * um mês em branco zere a previsão; seis reagiria devagar demais.
 */
const PACE_MONTHS = 3

function monthsBetween(from: Date, to: Date): number {
  return (
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth())
  )
}

function addMonths(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1))
}

export function computeGoalProgress(
  goal: GoalInput,
  contributions: ContributionInput[],
  today: Date,
): GoalProgress {
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount)
  const pct =
    goal.targetAmount <= 0
      ? 0
      : Math.min(100, Math.max(0, Math.round((goal.currentAmount / goal.targetAmount) * 100)))

  const currentMonth = startOfMonth(today)
  const windowStart = addMonths(currentMonth, -PACE_MONTHS)

  // O mês corrente fica de fora: no dia 2 ele está quase vazio e puxaria a
  // previsão para longe todo início de mês.
  let total = 0
  for (const contribution of contributions) {
    if (contribution.goalId !== goal.id) continue
    if (contribution.date < windowStart) continue
    if (contribution.date >= currentMonth) continue
    total += contribution.amount
  }

  // Meta nova não divide o que guardou por três meses que não existiram —
  // nasceria "atrasada" sem motivo. Piso de 1 evita divisão por zero no mês
  // em que a meta foi criada.
  const elapsed = monthsBetween(startOfMonth(goal.createdAt), currentMonth)
  const divisor = Math.min(PACE_MONTHS, Math.max(1, elapsed))
  const monthlyPace = Math.round(total / divisor)

  const forecast =
    remaining === 0
      ? currentMonth
      : monthlyPace === 0
        ? null
        : addMonths(currentMonth, Math.ceil(remaining / monthlyPace))

  return {
    goalId: goal.id,
    pct,
    remaining,
    monthlyPace,
    forecast,
    status: computeStatus(goal, remaining, monthlyPace, forecast),
  }
}

function computeStatus(
  goal: GoalInput,
  remaining: number,
  monthlyPace: number,
  forecast: Date | null,
): GoalStatus {
  if (goal.completed || remaining === 0) return 'concluida'
  // Antes de "em andamento": a spec (seção 7) exige que meta sem aporte
  // nenhum apareça como "sem ritmo", inclusive quando também não tem prazo.
  if (monthlyPace === 0 || forecast === null) return 'semRitmo'
  if (goal.deadline === null) return 'emAndamento'

  // Comparação por mês, não por dia: uma média de 3 meses não tem precisão
  // de dia, e apresentar "nov/2026" e comparar dias se contradiria.
  const diff = monthsBetween(startOfMonth(goal.deadline), forecast)
  if (diff < 0) return 'adiantada'
  if (diff === 0) return 'noRitmo'
  return 'atrasada'
}
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- finance/goals`
Expected: PASS — todos os casos.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/goals.ts lib/finance/goals.test.ts
git commit -m "feat: adiciona progresso, ritmo, previsão e status de meta"
```

---

## Task 3: KPIs do topo da tela de Metas

**Files:**
- Modify: `lib/finance/goals.ts`
- Test: `lib/finance/goals.test.ts` (acrescentar describe)

**Interfaces:**
- Consumes: `GoalInput`, `GoalProgress` da Task 2
- Produces:
  - `interface GoalsOverview { totalSaved: number; activeCount: number; nextAchievement: { goalId: string; pct: number } | null; averagePct: number }`
  - `computeGoalsOverview(goals: GoalInput[], progresses: GoalProgress[]): GoalsOverview`

- [ ] **Step 1: Escrever os testes que falham**

Acrescentar ao fim de `lib/finance/goals.test.ts`:

```ts
import { computeGoalsOverview } from './goals'

describe('computeGoalsOverview', () => {
  const reserva = goal({ id: 'reserva', targetAmount: 100_000, currentAmount: 80_000 })
  const viagem = goal({ id: 'viagem', targetAmount: 100_000, currentAmount: 20_000 })
  const notebook = goal({
    id: 'notebook',
    targetAmount: 50_000,
    currentAmount: 50_000,
    completed: true,
  })

  function progressesOf(goals: GoalInput[]) {
    return goals.map((g) => computeGoalProgress(g, [], TODAY))
  }

  it('devolve estrutura zerada sem metas', () => {
    expect(computeGoalsOverview([], [])).toEqual({
      totalSaved: 0,
      activeCount: 0,
      nextAchievement: null,
      averagePct: 0,
    })
  })

  it('soma o acumulado de todas as metas, inclusive as concluídas', () => {
    const goals = [reserva, viagem, notebook]

    expect(computeGoalsOverview(goals, progressesOf(goals)).totalSaved).toBe(150_000)
  })

  it('conta como ativas só as não concluídas', () => {
    const goals = [reserva, viagem, notebook]

    expect(computeGoalsOverview(goals, progressesOf(goals)).activeCount).toBe(2)
  })

  it('elege como próxima conquista a meta ativa de maior progresso', () => {
    const goals = [reserva, viagem, notebook]

    expect(computeGoalsOverview(goals, progressesOf(goals)).nextAchievement).toEqual({
      goalId: 'reserva',
      pct: 80,
    })
  })

  it('desempata pelo menor valor faltante', () => {
    // Duas metas em 50%: falta menos na de alvo menor.
    const grande = goal({ id: 'grande', targetAmount: 200_000, currentAmount: 100_000 })
    const pequena = goal({ id: 'pequena', targetAmount: 40_000, currentAmount: 20_000 })
    const goals = [grande, pequena]

    expect(computeGoalsOverview(goals, progressesOf(goals)).nextAchievement).toEqual({
      goalId: 'pequena',
      pct: 50,
    })
  })

  it('calcula a média de progresso só entre as ativas', () => {
    const goals = [reserva, viagem, notebook]

    // (80 + 20) / 2 = 50 — os 100% da concluída ficam de fora.
    expect(computeGoalsOverview(goals, progressesOf(goals)).averagePct).toBe(50)
  })

  it('não divide por zero quando todas estão concluídas', () => {
    const goals = [notebook]
    const overview = computeGoalsOverview(goals, progressesOf(goals))

    expect(overview.averagePct).toBe(0)
    expect(overview.nextAchievement).toBeNull()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- finance/goals`
Expected: FAIL — "computeGoalsOverview is not a function"

- [ ] **Step 3: Escrever a implementação mínima**

Acrescentar ao fim de `lib/finance/goals.ts`:

```ts
export interface GoalsOverview {
  totalSaved: number
  activeCount: number
  /** Meta ativa de maior progresso; empate desempata pelo menor faltante. */
  nextAchievement: { goalId: string; pct: number } | null
  /** Média simples dos percentuais das metas ativas, 0–100. */
  averagePct: number
}

export function computeGoalsOverview(
  goals: GoalInput[],
  progresses: GoalProgress[],
): GoalsOverview {
  const byId = new Map(progresses.map((progress) => [progress.goalId, progress]))

  let totalSaved = 0
  let activeCount = 0
  let pctSum = 0
  let nextAchievement: { goalId: string; pct: number } | null = null
  let nextRemaining = 0

  for (const goal of goals) {
    totalSaved += goal.currentAmount

    const progress = byId.get(goal.id)
    if (!progress || progress.status === 'concluida') continue

    activeCount += 1
    pctSum += progress.pct

    const better =
      nextAchievement === null ||
      progress.pct > nextAchievement.pct ||
      (progress.pct === nextAchievement.pct && progress.remaining < nextRemaining)

    if (better) {
      nextAchievement = { goalId: goal.id, pct: progress.pct }
      nextRemaining = progress.remaining
    }
  }

  return {
    totalSaved,
    activeCount,
    nextAchievement,
    averagePct: activeCount === 0 ? 0 : Math.round(pctSum / activeCount),
  }
}
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- finance/goals`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/finance/goals.ts lib/finance/goals.test.ts
git commit -m "feat: adiciona os KPIs do topo da tela de Metas"
```

---

## Task 4: Série acumulada de 6 meses

**Files:**
- Create: `lib/finance/goalSeries.ts`
- Test: `lib/finance/goalSeries.test.ts`

**Interfaces:**
- Consumes: `ContributionInput` de `lib/finance/goals.ts`; `lastNMonths`, `startOfMonth` de `lib/finance/period.ts`
- Produces:
  - `interface GoalsMonthlyPoint { month: Date; total: number }`
  - `computeGoalsSeries(currentTotal: number, contributions: ContributionInput[], today: Date, months: number): GoalsMonthlyPoint[]`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/goalSeries.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { computeGoalsSeries } from './goalSeries'
import type { ContributionInput } from './goals'

const TODAY = new Date('2026-07-15T00:00:00Z')

function contribution(date: string, amount: number): ContributionInput {
  return { goalId: 'goal-1', amount, date: new Date(`${date}T00:00:00Z`) }
}

describe('computeGoalsSeries', () => {
  it('devolve um ponto por mês, em ordem crescente', () => {
    const series = computeGoalsSeries(0, [], TODAY, 6)

    expect(series).toHaveLength(6)
    expect(series[0].month).toEqual(new Date('2026-02-01T00:00:00Z'))
    expect(series[5].month).toEqual(new Date('2026-07-01T00:00:00Z'))
  })

  it('fecha o último ponto no total de hoje', () => {
    const series = computeGoalsSeries(120_000, [contribution('2026-07-03', 20_000)], TODAY, 6)

    expect(series[5].total).toBe(120_000)
  })

  it('reconstrói os meses anteriores subtraindo os aportes posteriores', () => {
    const series = computeGoalsSeries(
      100_000,
      [contribution('2026-06-10', 30_000), contribution('2026-07-05', 20_000)],
      TODAY,
      6,
    )

    // Julho: 100.000. Junho: 100.000 − 20.000 (aportes de julho) = 80.000.
    // Maio: 80.000 − 30.000 (aportes de junho) = 50.000.
    expect(series[5].total).toBe(100_000)
    expect(series[4].total).toBe(80_000)
    expect(series[3].total).toBe(50_000)
  })

  it('mantém o ponto anterior num mês sem aporte, em vez de zerar', () => {
    const series = computeGoalsSeries(100_000, [contribution('2026-07-05', 20_000)], TODAY, 6)

    expect(series[4].total).toBe(80_000)
    expect(series[3].total).toBe(80_000)
    expect(series[0].total).toBe(80_000)
  })

  it('soma todas as metas: aportes de metas diferentes entram na mesma série', () => {
    const series = computeGoalsSeries(
      100_000,
      [
        { goalId: 'a', amount: 10_000, date: new Date('2026-07-02T00:00:00Z') },
        { goalId: 'b', amount: 15_000, date: new Date('2026-07-03T00:00:00Z') },
      ],
      TODAY,
      6,
    )

    expect(series[4].total).toBe(75_000)
  })

  it('atravessa a virada de ano', () => {
    const series = computeGoalsSeries(50_000, [], new Date('2027-01-20T00:00:00Z'), 6)

    expect(series[0].month).toEqual(new Date('2026-08-01T00:00:00Z'))
    expect(series[5].month).toEqual(new Date('2027-01-01T00:00:00Z'))
  })

  it('ignora aportes fora da janela', () => {
    const series = computeGoalsSeries(100_000, [contribution('2025-12-10', 40_000)], TODAY, 6)

    expect(series[0].total).toBe(100_000)
  })

  it('nunca devolve total negativo', () => {
    // Dado inconsistente (aporte maior que o acumulado atual) não vira
    // gráfico abaixo de zero.
    const series = computeGoalsSeries(10_000, [contribution('2026-07-05', 50_000)], TODAY, 6)

    expect(series[4].total).toBe(0)
  })

  it('devolve série zerada quando não há nada guardado', () => {
    const series = computeGoalsSeries(0, [], TODAY, 6)

    expect(series.every((point) => point.total === 0)).toBe(true)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- goalSeries`
Expected: FAIL — "Failed to resolve import './goalSeries'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `lib/finance/goalSeries.ts`:

```ts
import { lastNMonths, startOfMonth } from './period'
import type { ContributionInput } from './goals'

/**
 * Nome próprio porque `MonthlyPoint` já existe em ./series com outra forma
 * (`{ month, expenses }`) — dois tipos homônimos e diferentes no mesmo
 * diretório confundiriam na importação.
 */
export interface GoalsMonthlyPoint {
  month: Date
  total: number
}

/**
 * Reconstrói a série para trás a partir do total de hoje, que é a verdade
 * conhecida (soma dos `valorAtual`). Somar o ledger desde o começo daria o
 * mesmo resultado, mas exigiria carregar todos os aportes de sempre para
 * desenhar seis pontos.
 */
export function computeGoalsSeries(
  currentTotal: number,
  contributions: ContributionInput[],
  today: Date,
  months: number,
): GoalsMonthlyPoint[] {
  const monthStarts = lastNMonths(today, months)

  // Quanto entrou em cada mês da janela, indexado pelo timestamp do primeiro
  // dia do mês.
  const byMonth = new Map<number, number>()
  for (const contribution of contributions) {
    const key = startOfMonth(contribution.date).getTime()
    byMonth.set(key, (byMonth.get(key) ?? 0) + contribution.amount)
  }

  const points: GoalsMonthlyPoint[] = new Array(monthStarts.length)
  let running = currentTotal

  for (let index = monthStarts.length - 1; index >= 0; index -= 1) {
    points[index] = { month: monthStarts[index], total: Math.max(0, running) }
    // O ponto do mês anterior é este total menos o que entrou neste mês.
    running -= byMonth.get(monthStarts[index].getTime()) ?? 0
  }

  return points
}
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- goalSeries`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/finance/goalSeries.ts lib/finance/goalSeries.test.ts
git commit -m "feat: adiciona a série acumulada de metas dos últimos 6 meses"
```

---

## Task 5: Uso de orçamento por categoria

**Files:**
- Create: `lib/finance/budgets.ts`
- Test: `lib/finance/budgets.test.ts`

**Interfaces:**
- Consumes: `AggregableTransaction` de `lib/finance/series.ts` (`{ date, amount, kind, categoryId }`)
- Produces:
  - `interface BudgetLimit { categoryId: string; monthlyAmount: number }`
  - `interface BudgetUsage { categoryId: string; limit: number; spent: number; usagePct: number; available: number; exceeded: boolean }`
  - `interface BudgetTotals { limit: number; spent: number; available: number; usagePct: number; exceeded: boolean }`
  - `computeBudgetUsage(limits: BudgetLimit[], transactions: AggregableTransaction[]): BudgetUsage[]`
  - `computeBudgetTotals(usages: BudgetUsage[]): BudgetTotals`

As transações chegam já recortadas pelo mês corrente e por `status: 'CONFIRMADA'` — quem faz os dois recortes é `findTransactionsInRange`, na camada de banco.

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/budgets.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { computeBudgetUsage, computeBudgetTotals } from './budgets'
import type { AggregableTransaction } from './series'

function expense(categoryId: string | null, amount: number): AggregableTransaction {
  return { date: new Date('2026-07-10T00:00:00Z'), amount, kind: 'DESPESA', categoryId }
}

function income(categoryId: string, amount: number): AggregableTransaction {
  return { date: new Date('2026-07-10T00:00:00Z'), amount, kind: 'RECEITA', categoryId }
}

describe('computeBudgetUsage', () => {
  it('devolve lista vazia sem limites', () => {
    expect(computeBudgetUsage([], [expense('alimentacao', 10_000)])).toEqual([])
  })

  it('calcula gasto, percentual e disponível', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 30_000), expense('alimentacao', 10_000)],
    )

    expect(usage.spent).toBe(40_000)
    expect(usage.usagePct).toBe(40)
    expect(usage.available).toBe(60_000)
    expect(usage.exceeded).toBe(false)
  })

  it('não conta gasto de outra categoria', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('transporte', 30_000), expense(null, 5_000)],
    )

    expect(usage.spent).toBe(0)
  })

  it('não conta receita como gasto', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 30_000), income('alimentacao', 50_000)],
    )

    expect(usage.spent).toBe(30_000)
  })

  it('trava o percentual em 100 e deixa o disponível negativo no estouro', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 130_000)],
    )

    expect(usage.usagePct).toBe(100)
    expect(usage.available).toBe(-30_000)
    expect(usage.exceeded).toBe(true)
  })

  it('ignora limite zero — é categoria sem limite, não categoria estourada', () => {
    const usages = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 0 }],
      [expense('alimentacao', 30_000)],
    )

    expect(usages).toEqual([])
  })

  it('gasto exatamente igual ao limite não conta como estouro', () => {
    const [usage] = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 100_000)],
    )

    expect(usage.usagePct).toBe(100)
    expect(usage.exceeded).toBe(false)
  })
})

describe('computeBudgetTotals', () => {
  it('devolve estrutura zerada sem limites', () => {
    expect(computeBudgetTotals([])).toEqual({
      limit: 0,
      spent: 0,
      available: 0,
      usagePct: 0,
      exceeded: false,
    })
  })

  it('soma limites e gastos das categorias com limite', () => {
    const usages = computeBudgetUsage(
      [
        { categoryId: 'alimentacao', monthlyAmount: 100_000 },
        { categoryId: 'transporte', monthlyAmount: 50_000 },
      ],
      [expense('alimentacao', 40_000), expense('transporte', 10_000), expense('lazer', 90_000)],
    )

    const totals = computeBudgetTotals(usages)

    // Lazer não tem limite: não entra nem no limite nem no gasto, senão o
    // "Disponível" mentiria.
    expect(totals.limit).toBe(150_000)
    expect(totals.spent).toBe(50_000)
    expect(totals.available).toBe(100_000)
    expect(totals.usagePct).toBe(33)
    expect(totals.exceeded).toBe(false)
  })

  it('acusa estouro no total', () => {
    const usages = computeBudgetUsage(
      [{ categoryId: 'alimentacao', monthlyAmount: 100_000 }],
      [expense('alimentacao', 120_000)],
    )

    const totals = computeBudgetTotals(usages)

    expect(totals.available).toBe(-20_000)
    expect(totals.usagePct).toBe(100)
    expect(totals.exceeded).toBe(true)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- finance/budgets`
Expected: FAIL — "Failed to resolve import './budgets'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `lib/finance/budgets.ts`:

```ts
import type { AggregableTransaction } from './series'

export interface BudgetLimit {
  categoryId: string
  monthlyAmount: number
}

export interface BudgetUsage {
  categoryId: string
  limit: number
  spent: number
  /** 0–100, travado em 100 no estouro — a barra não pode vazar do container. */
  usagePct: number
  /** Negativo quando estourou. */
  available: number
  exceeded: boolean
}

export interface BudgetTotals {
  limit: number
  spent: number
  available: number
  usagePct: number
  exceeded: boolean
}

/**
 * As transações chegam já recortadas pelo mês corrente e por `CONFIRMADA` —
 * os dois recortes acontecem em `findTransactionsInRange`.
 *
 * Limite zero significa categoria **sem** limite: fica de fora da lista, e
 * portanto dos totais. Tratá-la como limite de R$ 0,00 faria toda categoria
 * sem orçamento aparecer estourada.
 */
export function computeBudgetUsage(
  limits: BudgetLimit[],
  transactions: AggregableTransaction[],
): BudgetUsage[] {
  const spentByCategory = new Map<string, number>()
  for (const transaction of transactions) {
    if (transaction.kind !== 'DESPESA') continue
    if (transaction.categoryId === null) continue
    spentByCategory.set(
      transaction.categoryId,
      (spentByCategory.get(transaction.categoryId) ?? 0) + transaction.amount,
    )
  }

  const usages: BudgetUsage[] = []
  for (const limit of limits) {
    if (limit.monthlyAmount <= 0) continue

    const spent = spentByCategory.get(limit.categoryId) ?? 0
    usages.push({
      categoryId: limit.categoryId,
      limit: limit.monthlyAmount,
      spent,
      usagePct: Math.min(100, Math.round((spent / limit.monthlyAmount) * 100)),
      available: limit.monthlyAmount - spent,
      exceeded: spent > limit.monthlyAmount,
    })
  }

  return usages
}

export function computeBudgetTotals(usages: BudgetUsage[]): BudgetTotals {
  let limit = 0
  let spent = 0

  for (const usage of usages) {
    limit += usage.limit
    spent += usage.spent
  }

  return {
    limit,
    spent,
    available: limit - spent,
    usagePct: limit === 0 ? 0 : Math.min(100, Math.round((spent / limit) * 100)),
    exceeded: spent > limit,
  }
}
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- finance/budgets`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/finance/budgets.ts lib/finance/budgets.test.ts
git commit -m "feat: adiciona o cálculo de uso de orçamento por categoria"
```

---

## Task 6: Consultas e escrita de metas

**Files:**
- Create: `lib/db/goals.ts`
- Modify: `lib/db/goals.test.ts` (criado na Task 1)

**Interfaces:**
- Consumes: `prisma` de `lib/db/client.ts`
- Produces:
  - `interface GoalRow { id: string; name: string; icon: string | null; targetAmount: number; currentAmount: number; deadline: Date | null; completed: boolean; createdAt: Date }`
  - `interface ContributionRow { goalId: string; amount: number; date: Date }`
  - `interface NewGoal { userId: string; name: string; targetAmount: number; deadline: Date | null }`
  - `listGoals(userId: string): Promise<GoalRow[]>`
  - `listContributions(userId: string, from: Date): Promise<ContributionRow[]>`
  - `createGoal(data: NewGoal): Promise<void>`
  - `addContribution(data: { userId: string; goalId: string; amount: number; date: Date }): Promise<boolean>`
  - `completeGoal(userId: string, goalId: string): Promise<boolean>`

- [ ] **Step 1: Escrever os testes que falham**

Substituir o conteúdo de `lib/db/goals.test.ts` por (o caso de cascade da Task 1 continua, agora junto dos novos):

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import {
  listGoals,
  listContributions,
  createGoal,
  addContribution,
  completeGoal,
} from './goals'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/creditCards.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/goals (integração)', () => {
  let userA: string
  let userB: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `goal-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `goal-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('apaga os aportes junto com a meta', async () => {
    const goal = await prisma.goal.create({
      data: { userId: userA, nome: 'Descartável', valorAlvo: 100_000 },
    })
    await prisma.goalContribution.create({
      data: { goalId: goal.id, valor: 50_000, data: new Date('2026-07-01T00:00:00Z') },
    })

    await prisma.goal.delete({ where: { id: goal.id } })

    expect(await prisma.goalContribution.count({ where: { goalId: goal.id } })).toBe(0)
  })

  it('cria e devolve a meta traduzida para o domínio em inglês', async () => {
    await createGoal({
      userId: userA,
      name: 'Reserva de emergência',
      targetAmount: 6_000_000,
      deadline: new Date('2026-12-01T00:00:00Z'),
    })

    const goal = (await listGoals(userA)).find((g) => g.name === 'Reserva de emergência')

    expect(goal).toBeDefined()
    expect(goal!.targetAmount).toBe(6_000_000)
    expect(goal!.currentAmount).toBe(0)
    expect(goal!.deadline).toEqual(new Date('2026-12-01T00:00:00Z'))
    expect(goal!.completed).toBe(false)
  })

  it('aceita meta sem prazo', async () => {
    await createGoal({ userId: userA, name: 'Sem prazo', targetAmount: 100_000, deadline: null })

    const goal = (await listGoals(userA)).find((g) => g.name === 'Sem prazo')

    expect(goal!.deadline).toBeNull()
  })

  it('não devolve meta de outro usuário', async () => {
    expect(await listGoals(userB)).toEqual([])
  })

  it('registra o aporte e incrementa o acumulado na mesma transação', async () => {
    await createGoal({ userId: userA, name: 'Viagem', targetAmount: 1_200_000, deadline: null })
    const viagem = (await listGoals(userA)).find((g) => g.name === 'Viagem')!

    const ok = await addContribution({
      userId: userA,
      goalId: viagem.id,
      amount: 80_000,
      date: new Date('2026-07-05T00:00:00Z'),
    })

    expect(ok).toBe(true)

    const updated = (await listGoals(userA)).find((g) => g.id === viagem.id)!
    expect(updated.currentAmount).toBe(80_000)

    const contributions = await listContributions(userA, new Date('2026-01-01T00:00:00Z'))
    expect(contributions).toContainEqual({
      goalId: viagem.id,
      amount: 80_000,
      date: new Date('2026-07-05T00:00:00Z'),
    })
  })

  it('recusa aporte em meta de outro usuário e não move o acumulado', async () => {
    const alheia = await prisma.goal.create({
      data: { userId: userB, nome: 'Meta do outro', valorAlvo: 100_000 },
    })

    const ok = await addContribution({
      userId: userA,
      goalId: alheia.id,
      amount: 50_000,
      date: new Date('2026-07-05T00:00:00Z'),
    })

    expect(ok).toBe(false)

    const untouched = await prisma.goal.findUniqueOrThrow({ where: { id: alheia.id } })
    expect(untouched.valorAtual).toBe(0)
    expect(await prisma.goalContribution.count({ where: { goalId: alheia.id } })).toBe(0)
  })

  it('não devolve aportes de outro usuário', async () => {
    const outra = await prisma.goal.create({
      data: { userId: userB, nome: 'Meta B', valorAlvo: 100_000 },
    })
    await prisma.goalContribution.create({
      data: { goalId: outra.id, valor: 10_000, data: new Date('2026-07-01T00:00:00Z') },
    })

    const contributions = await listContributions(userA, new Date('2026-01-01T00:00:00Z'))

    expect(contributions.every((c) => c.goalId !== outra.id)).toBe(true)
  })

  it('não devolve aportes anteriores à janela pedida', async () => {
    const goal = (await listGoals(userA)).find((g) => g.name === 'Viagem')!
    await prisma.goalContribution.create({
      data: { goalId: goal.id, valor: 12_345, data: new Date('2025-01-10T00:00:00Z') },
    })

    const contributions = await listContributions(userA, new Date('2026-01-01T00:00:00Z'))

    expect(contributions.some((c) => c.amount === 12_345)).toBe(false)
  })

  it('marca a meta como concluída', async () => {
    const goal = (await listGoals(userA)).find((g) => g.name === 'Sem prazo')!

    expect(await completeGoal(userA, goal.id)).toBe(true)
    expect((await listGoals(userA)).find((g) => g.id === goal.id)!.completed).toBe(true)
  })

  it('recusa concluir meta de outro usuário', async () => {
    const alheia = await prisma.goal.create({
      data: { userId: userB, nome: 'Outra do outro', valorAlvo: 100_000 },
    })

    expect(await completeGoal(userA, alheia.id)).toBe(false)
    expect((await prisma.goal.findUniqueOrThrow({ where: { id: alheia.id } })).concluida).toBe(false)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- db/goals`
Expected: FAIL — "Failed to resolve import './goals'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `lib/db/goals.ts`:

```ts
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
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- db/goals`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/db/goals.ts lib/db/goals.test.ts
git commit -m "feat: adiciona consultas e escrita de metas e aportes"
```

---

## Task 7: Consultas e escrita de limites de orçamento

**Files:**
- Create: `lib/db/budgets.ts`
- Test: `lib/db/budgets.test.ts`

**Interfaces:**
- Consumes: `prisma` de `lib/db/client.ts`
- Produces:
  - `interface BudgetLimitRow { categoryId: string; monthlyAmount: number; month: Date }`
  - `currentBudgetLimits(userId: string, month: Date): Promise<BudgetLimitRow[]>`
  - `setBudgetLimit(data: { userId: string; categoryId: string; month: Date; monthlyAmount: number }): Promise<boolean>`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/db/budgets.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { currentBudgetLimits, setBudgetLimit } from './budgets'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/creditCards.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

const JUNHO = new Date('2026-06-01T00:00:00Z')
const JULHO = new Date('2026-07-01T00:00:00Z')

describe('lib/db/budgets (integração)', () => {
  let userA: string
  let userB: string
  let categoryA: string
  let categoryB: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `budget-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `budget-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const catA = await prisma.category.create({
      data: { userId: userA, nome: 'Alimentação', icone: '🍽️', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' },
    })
    categoryA = catA.id

    const catB = await prisma.category.create({
      data: { userId: userB, nome: 'Alimentação', icone: '🍽️', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' },
    })
    categoryB = catB.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('devolve lista vazia quando não há limite nenhum', async () => {
    expect(await currentBudgetLimits(userA, JULHO)).toEqual([])
  })

  it('grava e devolve o limite do mês', async () => {
    expect(
      await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JULHO, monthlyAmount: 80_000 }),
    ).toBe(true)

    expect(await currentBudgetLimits(userA, JULHO)).toEqual([
      { categoryId: categoryA, monthlyAmount: 80_000, month: JULHO },
    ])
  })

  it('gravar duas vezes no mesmo mês atualiza a linha, sem violar o unique', async () => {
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JULHO, monthlyAmount: 95_000 })

    const limits = await currentBudgetLimits(userA, JULHO)

    expect(limits).toHaveLength(1)
    expect(limits[0].monthlyAmount).toBe(95_000)
  })

  it('usa o limite do mês anterior quando o mês corrente não tem linha', async () => {
    await setBudgetLimit({ userId: userA, categoryId: categoryA, month: JUNHO, monthlyAmount: 50_000 })
    await prisma.budget.deleteMany({ where: { userId: userA, mesReferencia: JULHO } })

    const limits = await currentBudgetLimits(userA, JULHO)

    expect(limits).toEqual([{ categoryId: categoryA, monthlyAmount: 50_000, month: JUNHO }])
  })

  it('não grava linha nova ao usar o fallback', async () => {
    await currentBudgetLimits(userA, JULHO)

    expect(await prisma.budget.count({ where: { userId: userA, mesReferencia: JULHO } })).toBe(0)
  })

  it('ignora limites de meses futuros', async () => {
    await setBudgetLimit({
      userId: userA,
      categoryId: categoryA,
      month: new Date('2026-09-01T00:00:00Z'),
      monthlyAmount: 999_999,
    })

    const limits = await currentBudgetLimits(userA, JULHO)

    expect(limits[0].monthlyAmount).toBe(50_000)
  })

  it('recusa gravar limite em categoria de outro usuário', async () => {
    expect(
      await setBudgetLimit({ userId: userA, categoryId: categoryB, month: JULHO, monthlyAmount: 10_000 }),
    ).toBe(false)

    expect(await prisma.budget.count({ where: { categoryId: categoryB } })).toBe(0)
  })

  it('não devolve limite de outro usuário', async () => {
    expect(await currentBudgetLimits(userB, JULHO)).toEqual([])
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- db/budgets`
Expected: FAIL — "Failed to resolve import './budgets'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `lib/db/budgets.ts`:

```ts
import { prisma } from './client'

export interface BudgetLimitRow {
  categoryId: string
  monthlyAmount: number
  /** Mês da linha que valeu — pode ser anterior ao consultado (fallback). */
  month: Date
}

/**
 * Limites vigentes no mês: a linha do próprio mês ou, na falta dela, a mais
 * recente já definida para aquela categoria.
 *
 * O fallback é de **leitura**: nada é gravado. Copiar as linhas na virada do
 * mês exigiria um job agendado que o projeto não tem, e um mês sem execução
 * deixaria o usuário sem orçamento nenhum (ver spec, decisão 6).
 */
export async function currentBudgetLimits(
  userId: string,
  month: Date,
): Promise<BudgetLimitRow[]> {
  const rows = await prisma.budget.findMany({
    where: { userId, mesReferencia: { lte: month } },
    orderBy: { mesReferencia: 'desc' },
  })

  // Com a ordem decrescente, a primeira linha de cada categoria é a mais
  // recente que já valeu.
  const latest = new Map<string, BudgetLimitRow>()
  for (const row of rows) {
    if (latest.has(row.categoryId)) continue
    latest.set(row.categoryId, {
      categoryId: row.categoryId,
      monthlyAmount: row.valorMensal,
      month: row.mesReferencia,
    })
  }

  return [...latest.values()]
}

/**
 * Devolve false quando a categoria não pertence ao usuário — mesma checagem
 * de posse de `createCreditCard`.
 */
export async function setBudgetLimit(data: {
  userId: string
  categoryId: string
  month: Date
  monthlyAmount: number
}): Promise<boolean> {
  const owns = await prisma.category.count({
    where: { id: data.categoryId, userId: data.userId },
  })
  if (owns === 0) return false

  await prisma.budget.upsert({
    where: {
      userId_categoryId_mesReferencia: {
        userId: data.userId,
        categoryId: data.categoryId,
        mesReferencia: data.month,
      },
    },
    create: {
      userId: data.userId,
      categoryId: data.categoryId,
      mesReferencia: data.month,
      valorMensal: data.monthlyAmount,
    },
    update: { valorMensal: data.monthlyAmount },
  })

  return true
}
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- db/budgets`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/db/budgets.ts lib/db/budgets.test.ts
git commit -m "feat: adiciona limites de orçamento com fallback entre meses"
```

---

## Task 8: Server Actions de metas e orçamento

**Files:**
- Create: `app/(app)/metas/actions.ts`
- Test: `app/(app)/metas/actions.test.ts`

**Interfaces:**
- Consumes: `createGoal`, `addContribution`, `completeGoal` (Task 6); `setBudgetLimit` (Task 7); `parseMoney` de `lib/finance/money.ts`; `todayLocal` de `lib/utils/todayLocal.ts`
- Produces:
  - `type ActionResult = { ok: true } | { ok: false; error: string }`
  - `addGoal(data: { name: string; targetAmount: string; deadline: string; currency: Currency }): Promise<ActionResult>`
  - `addGoalContribution(data: { goalId: string; amount: string; date: string; currency: Currency }): Promise<ActionResult>`
  - `finishGoal(goalId: string): Promise<ActionResult>`
  - `saveBudgetLimit(data: { categoryId: string; amount: string; currency: Currency }): Promise<ActionResult>`

`deadline` chega como `YYYY-MM` (de um `<input type="month">`) ou string vazia; `date`, como `YYYY-MM-DD` (de um `<input type="date">`).

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/metas/actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mesma forma de mock de app/(app)/transacoes/actions.test.ts: vi.mock é
// içado para o topo, então os imports abaixo já chegam mockados.
vi.mock('@/lib/db/goals', () => ({
  createGoal: vi.fn(),
  addContribution: vi.fn(),
  completeGoal: vi.fn(),
}))
vi.mock('@/lib/db/budgets', () => ({ setBudgetLimit: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createGoal, addContribution, completeGoal } from '@/lib/db/goals'
import { setBudgetLimit } from '@/lib/db/budgets'
import { auth } from '@/lib/auth'
import { addGoal, addGoalContribution, finishGoal, saveBudgetLimit } from './actions'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(createGoal).mockResolvedValue(undefined)
  vi.mocked(addContribution).mockResolvedValue(true)
  vi.mocked(completeGoal).mockResolvedValue(true)
  vi.mocked(setBudgetLimit).mockResolvedValue(true)
})

describe('addGoal', () => {
  it('cria a meta convertendo valor e prazo', async () => {
    const result = await addGoal({
      name: 'Reserva',
      targetAmount: '6.000,00',
      deadline: '2026-12',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: true })
    expect(createGoal).toHaveBeenCalledWith({
      userId: 'user-1',
      name: 'Reserva',
      targetAmount: 600_000,
      deadline: new Date('2026-12-01T00:00:00Z'),
    })
  })

  it('aceita meta sem prazo', async () => {
    await addGoal({ name: 'Reserva', targetAmount: '100,00', deadline: '', currency: 'BRL' })

    expect(createGoal).toHaveBeenCalledWith(expect.objectContaining({ deadline: null }))
  })

  it('recusa nome vazio', async () => {
    const result = await addGoal({
      name: '   ',
      targetAmount: '100,00',
      deadline: '',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Informe um nome para a meta.' })
    expect(createGoal).not.toHaveBeenCalled()
  })

  it('recusa valor-alvo zero', async () => {
    const result = await addGoal({
      name: 'Reserva',
      targetAmount: '0,00',
      deadline: '',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Informe um valor maior que zero.' })
    expect(createGoal).not.toHaveBeenCalled()
  })

  it('recusa sem sessão', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const result = await addGoal({
      name: 'Reserva',
      targetAmount: '100,00',
      deadline: '',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
  })
})

describe('addGoalContribution', () => {
  it('registra o aporte', async () => {
    const result = await addGoalContribution({
      goalId: 'goal-1',
      amount: '500,00',
      date: '2026-07-05',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: true })
    expect(addContribution).toHaveBeenCalledWith({
      userId: 'user-1',
      goalId: 'goal-1',
      amount: 50_000,
      date: new Date('2026-07-05T00:00:00Z'),
    })
  })

  it('recusa valor zero', async () => {
    const result = await addGoalContribution({
      goalId: 'goal-1',
      amount: '0',
      date: '2026-07-05',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Informe um valor maior que zero.' })
    expect(addContribution).not.toHaveBeenCalled()
  })

  it('recusa data futura', async () => {
    const amanha = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 10)

    const result = await addGoalContribution({
      goalId: 'goal-1',
      amount: '100,00',
      date: amanha,
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'A data do aporte não pode ser futura.' })
    expect(addContribution).not.toHaveBeenCalled()
  })

  it('devolve erro genérico quando a meta não é do usuário', async () => {
    vi.mocked(addContribution).mockResolvedValue(false)

    const result = await addGoalContribution({
      goalId: 'goal-alheia',
      amount: '100,00',
      date: '2026-07-05',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Meta não encontrada.' })
  })
})

describe('finishGoal', () => {
  it('conclui a meta', async () => {
    expect(await finishGoal('goal-1')).toEqual({ ok: true })
    expect(completeGoal).toHaveBeenCalledWith('user-1', 'goal-1')
  })

  it('devolve erro genérico quando a meta não é do usuário', async () => {
    vi.mocked(completeGoal).mockResolvedValue(false)

    expect(await finishGoal('goal-alheia')).toEqual({ ok: false, error: 'Meta não encontrada.' })
  })
})

describe('saveBudgetLimit', () => {
  it('grava o limite no mês corrente', async () => {
    const result = await saveBudgetLimit({
      categoryId: 'cat-1',
      amount: '800,00',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: true })
    expect(setBudgetLimit).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', categoryId: 'cat-1', monthlyAmount: 80_000 }),
    )
  })

  it('aceita zero, que equivale a remover o limite', async () => {
    const result = await saveBudgetLimit({ categoryId: 'cat-1', amount: '0', currency: 'BRL' })

    expect(result).toEqual({ ok: true })
    expect(setBudgetLimit).toHaveBeenCalledWith(
      expect.objectContaining({ monthlyAmount: 0 }),
    )
  })

  it('recusa valor ilegível', async () => {
    const result = await saveBudgetLimit({ categoryId: 'cat-1', amount: 'abc', currency: 'BRL' })

    expect(result).toEqual({ ok: false, error: 'Informe um valor válido.' })
    expect(setBudgetLimit).not.toHaveBeenCalled()
  })

  it('devolve erro genérico quando a categoria não é do usuário', async () => {
    vi.mocked(setBudgetLimit).mockResolvedValue(false)

    const result = await saveBudgetLimit({
      categoryId: 'cat-alheia',
      amount: '100,00',
      currency: 'BRL',
    })

    expect(result).toEqual({ ok: false, error: 'Categoria não encontrada.' })
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- metas/actions`
Expected: FAIL — "Failed to resolve import './actions'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `app/(app)/metas/actions.ts`:

```ts
'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { createGoal, addContribution, completeGoal } from '@/lib/db/goals'
import { setBudgetLimit } from '@/lib/db/budgets'
import { parseMoney, type Currency } from '@/lib/finance/money'
import { startOfMonth } from '@/lib/finance/period'
import { todayLocal } from '@/lib/utils/todayLocal'

export type ActionResult = { ok: true } | { ok: false; error: string }

const currencySchema = z.enum(['BRL', 'USD', 'EUR', 'GBP'])

const newGoalSchema = z.object({
  name: z.string().trim().min(1, { message: 'Informe um nome para a meta.' }),
  targetAmount: z.string().min(1, { message: 'Informe um valor maior que zero.' }),
  // Vazio = meta sem prazo; o resto vem de <input type="month">.
  deadline: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}$/)]),
  currency: currencySchema,
})

const contributionSchema = z.object({
  goalId: z.string().min(1),
  amount: z.string().min(1, { message: 'Informe um valor maior que zero.' }),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Informe uma data válida.' }),
  currency: currencySchema,
})

const budgetLimitSchema = z.object({
  categoryId: z.string().min(1),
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
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- metas/actions`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/metas/actions.ts app/\(app\)/metas/actions.test.ts
git commit -m "feat: adiciona as Server Actions de metas e limites"
```

---

## Task 9: Paleta de cores das metas

**Files:**
- Create: `app/(app)/metas/goalColors.ts`
- Test: `app/(app)/metas/goalColors.test.ts`

**Interfaces:**
- Consumes: nada
- Produces: `goalColor(id: string): string`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/metas/goalColors.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { goalColor } from './goalColors'

describe('goalColor', () => {
  it('devolve sempre a mesma cor para o mesmo id', () => {
    expect(goalColor('goal-abc')).toBe(goalColor('goal-abc'))
  })

  it('devolve uma cor da paleta', () => {
    expect(goalColor('goal-abc')).toMatch(/^oklch\(/)
  })

  it('distribui ids diferentes por cores diferentes', () => {
    const cores = new Set(['a', 'b', 'c', 'd'].map(goalColor))

    expect(cores.size).toBeGreaterThan(1)
  })

  it('não quebra com id vazio', () => {
    expect(goalColor('')).toMatch(/^oklch\(/)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- goalColors`
Expected: FAIL — "Failed to resolve import './goalColors'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `app/(app)/metas/goalColors.ts`:

```ts
/**
 * O design pinta uma faixa colorida por meta, mas `Goal` não tem campo de
 * cor e uma migration só para isso não se paga (ver spec, decisão 8). A cor
 * sai daqui, indexada pelo id — determinística, então nenhuma meta troca de
 * cor entre um render e outro.
 *
 * Mesma família de valores das categorias padrão (lib/db/categories.ts).
 */
const PALETTE = [
  'oklch(56% 0.16 275)',
  'oklch(60% 0.13 155)',
  'oklch(50% 0.13 70)',
  'oklch(58% 0.16 25)',
  'oklch(56% 0.13 305)',
  'oklch(58% 0.12 195)',
] as const

export function goalColor(id: string): string {
  let hash = 0
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) % PALETTE.length
  }

  return PALETTE[hash]
}
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- goalColors`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/metas/goalColors.ts app/\(app\)/metas/goalColors.test.ts
git commit -m "feat: adiciona a paleta determinística de cores de meta"
```

---

## Task 10: Card da meta e KPIs do topo

**Files:**
- Create: `app/(app)/metas/GoalItem.tsx`, `app/(app)/metas/GoalsSummary.tsx`
- Test: `app/(app)/metas/GoalItem.test.tsx`

**Interfaces:**
- Consumes: `GoalRow` (Task 6); `GoalProgress`, `GoalsOverview` (Tasks 2 e 3); `goalColor` (Task 9); `formatMoney` de `lib/finance/money.ts`; `monthLabel` de `lib/finance/period.ts`
- Produces:
  - `<GoalItem goal={GoalRow} progress={GoalProgress} currency={Currency} onContribute={() => void} onComplete={() => void} />`
  - `<GoalsSummary overview={GoalsOverview} nextAchievementName={string | null} currency={Currency} />`

`GoalItem` é Client Component: tem dois botões que abrem modal e chamam ação.

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/metas/GoalItem.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { GoalItem } from './GoalItem'
import type { GoalRow } from '@/lib/db/goals'
import type { GoalProgress } from '@/lib/finance/goals'

function goal(overrides: Partial<GoalRow> = {}): GoalRow {
  return {
    id: overrides.id ?? 'goal-1',
    name: overrides.name ?? 'Reserva de emergência',
    icon: overrides.icon ?? null,
    targetAmount: overrides.targetAmount ?? 600_000,
    currentAmount: overrides.currentAmount ?? 450_000,
    deadline: overrides.deadline ?? new Date('2026-12-01T00:00:00Z'),
    completed: overrides.completed ?? false,
    createdAt: overrides.createdAt ?? new Date('2026-01-01T00:00:00Z'),
  }
}

function progress(overrides: Partial<GoalProgress> = {}): GoalProgress {
  return {
    goalId: overrides.goalId ?? 'goal-1',
    pct: overrides.pct ?? 75,
    remaining: overrides.remaining ?? 150_000,
    monthlyPace: overrides.monthlyPace ?? 50_000,
    forecast: overrides.forecast ?? new Date('2026-11-01T00:00:00Z'),
    status: overrides.status ?? 'adiantada',
  }
}

const noop = () => {}

describe('GoalItem', () => {
  it('mostra acumulado, objetivo e progresso', () => {
    render(
      <GoalItem
        goal={goal()}
        progress={progress()}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByText('Reserva de emergência')).toBeInTheDocument()
    expect(screen.getByText('R$ 4.500,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 6.000,00')).toBeInTheDocument()
    expect(screen.getByText(/75% concluído/)).toBeInTheDocument()
    expect(screen.getByText(/faltam R\$ 1\.500,00/)).toBeInTheDocument()
  })

  it('mostra previsão e prazo formatados por mês', () => {
    render(
      <GoalItem
        goal={goal()}
        progress={progress()}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByText(/Previsão: nov\/2026/)).toBeInTheDocument()
    expect(screen.getByText(/Prazo: dez\/2026/)).toBeInTheDocument()
  })

  it('mostra travessão quando não há previsão', () => {
    render(
      <GoalItem
        goal={goal()}
        progress={progress({ forecast: null, monthlyPace: 0, status: 'semRitmo' })}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByText('Previsão: —')).toBeInTheDocument()
  })

  it('mostra "sem prazo" quando a meta não tem prazo', () => {
    render(
      <GoalItem
        goal={goal({ deadline: null })}
        progress={progress({ status: 'emAndamento' })}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByText('Prazo: sem prazo')).toBeInTheDocument()
  })

  it('rotula cada status com o texto do design', () => {
    const rotulos: Array<[GoalProgress['status'], string]> = [
      ['concluida', 'concluída'],
      ['adiantada', 'adiantada'],
      ['noRitmo', 'no ritmo'],
      ['atrasada', 'atrasada'],
      ['semRitmo', 'sem ritmo'],
      ['emAndamento', 'em andamento'],
    ]

    for (const [status, rotulo] of rotulos) {
      const { unmount } = render(
        <GoalItem
          goal={goal()}
          progress={progress({ status })}
          currency="BRL"
          onContribute={noop}
          onComplete={noop}
        />,
      )

      expect(screen.getByText(rotulo)).toBeInTheDocument()
      unmount()
    }
  })

  it('limita a barra a 100%', () => {
    render(
      <GoalItem
        goal={goal({ currentAmount: 900_000 })}
        progress={progress({ pct: 100, remaining: 0, status: 'concluida' })}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByTestId('goal-bar')).toHaveStyle({ width: '100%' })
  })

  it('chama onContribute ao clicar em Registrar aporte', async () => {
    const onContribute = vi.fn()
    render(
      <GoalItem
        goal={goal()}
        progress={progress()}
        currency="BRL"
        onContribute={onContribute}
        onComplete={noop}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Registrar aporte' }))

    expect(onContribute).toHaveBeenCalledOnce()
  })

  it('esconde as ações da meta concluída', () => {
    render(
      <GoalItem
        goal={goal({ completed: true })}
        progress={progress({ status: 'concluida' })}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.queryByRole('button', { name: 'Registrar aporte' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar como concluída' })).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- GoalItem`
Expected: FAIL — "Failed to resolve import './GoalItem'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `app/(app)/metas/GoalItem.tsx`:

```tsx
'use client'

import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { monthLabel } from '@/lib/finance/period'
import type { GoalProgress, GoalStatus } from '@/lib/finance/goals'
import type { GoalRow } from '@/lib/db/goals'
import { goalColor } from './goalColors'

const STATUS_LABEL: Record<GoalStatus, string> = {
  concluida: 'concluída',
  adiantada: 'adiantada',
  noRitmo: 'no ritmo',
  atrasada: 'atrasada',
  semRitmo: 'sem ritmo',
  emAndamento: 'em andamento',
}

const STATUS_TONE: Record<GoalStatus, string> = {
  concluida: 'text-success',
  adiantada: 'text-success',
  noRitmo: 'text-ink-soft',
  atrasada: 'text-danger',
  semRitmo: 'text-warning',
  emAndamento: 'text-ink-soft',
}

/** "nov/2026" — mesmo formato do design, sempre em UTC. */
function formatMonth(date: Date): string {
  return `${monthLabel(date)}/${date.getUTCFullYear()}`
}

export function GoalItem({
  goal,
  progress,
  currency,
  onContribute,
  onComplete,
}: {
  goal: GoalRow
  progress: GoalProgress
  currency: Currency
  onContribute: () => void
  onComplete: () => void
}) {
  const color = goalColor(goal.id)

  return (
    <Card className="relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-0.75" style={{ background: color }} />

      <div className="flex items-center justify-between gap-2">
        <div className="truncate text-[15px] font-bold tracking-[-0.005em] text-ink-strong">
          {goal.name}
        </div>
        <span
          className={`shrink-0 rounded-full bg-field px-2.25 py-0.5 text-[10.5px] font-semibold ${STATUS_TONE[progress.status]}`}
        >
          {STATUS_LABEL[progress.status]}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-5">
        <div>
          <div className="text-[11px] text-ink-soft">Acumulado</div>
          <div className="text-[20px] font-bold tracking-[-0.01em] text-ink-strong tabular-nums">
            {formatMoney(goal.currentAmount, currency)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-ink-soft">Objetivo</div>
          <div className="text-[13px] font-semibold text-ink-soft">
            {formatMoney(goal.targetAmount, currency)}
          </div>
        </div>
      </div>

      <div className="mt-3.5 h-2 rounded-sm bg-field">
        <div
          data-testid="goal-bar"
          className="h-full rounded-sm transition-[width]"
          style={{ width: `${Math.min(100, progress.pct)}%`, background: color }}
        />
      </div>

      <div className="mt-2 text-[12px] text-ink-soft">
        {progress.pct}% concluído · faltam {formatMoney(progress.remaining, currency)}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5 text-[12px] text-ink-soft">
        <span>Previsão: {progress.forecast ? formatMonth(progress.forecast) : '—'}</span>
        <span>Prazo: {goal.deadline ? formatMonth(goal.deadline) : 'sem prazo'}</span>
      </div>

      {!goal.completed && (
        <div className="mt-3.5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onComplete}>
            Marcar como concluída
          </Button>
          <Button variant="secondary" onClick={onContribute}>
            Registrar aporte
          </Button>
        </div>
      )}
    </Card>
  )
}
```

Criar `app/(app)/metas/GoalsSummary.tsx`:

```tsx
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { GoalsOverview } from '@/lib/finance/goals'

/**
 * Segue o CardsSummary do Sub-projeto 4 — quatro indicadores simples — e não
 * o SummaryCard do Dashboard, que tem detalhamento por instituição.
 */
export function GoalsSummary({
  overview,
  nextAchievementName,
  currency,
}: {
  overview: GoalsOverview
  nextAchievementName: string | null
  currency: Currency
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4.5">
      <Metric label="Total economizado" value={formatMoney(overview.totalSaved, currency)} />
      <Metric label="Metas ativas" value={String(overview.activeCount)} />
      <Metric
        label="Próxima conquista"
        value={nextAchievementName ?? '—'}
        caption={
          overview.nextAchievement ? `${overview.nextAchievement.pct}% concluída` : undefined
        }
      />
      <Metric label="Progresso médio" value={`${overview.averagePct}%`} />
    </div>
  )
}

function Metric({
  label,
  value,
  caption,
}: {
  label: string
  value: string
  caption?: string
}) {
  return (
    <Card>
      <div className="text-[12.5px] font-medium text-ink-soft">{label}</div>
      <div className="mt-2 truncate text-[22px] font-bold tracking-[-0.01em] text-ink-strong tabular-nums">
        {value}
      </div>
      {caption && <div className="mt-1.5 text-[12px] text-ink-soft">{caption}</div>}
    </Card>
  )
}
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- GoalItem`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/metas/GoalItem.tsx app/\(app\)/metas/GoalItem.test.tsx app/\(app\)/metas/GoalsSummary.tsx
git commit -m "feat: adiciona o card de meta e os KPIs do topo"
```

---

## Task 11: Evolução, próximas conquistas, limites e recomendações

**Files:**
- Create: `app/(app)/metas/GoalsEvolution.tsx`, `app/(app)/metas/UpcomingAchievements.tsx`, `app/(app)/metas/CategoryLimits.tsx`, `app/(app)/metas/EchoRecommendations.tsx`
- Test: `app/(app)/metas/CategoryLimits.test.tsx`

**Interfaces:**
- Consumes: `GoalsMonthlyPoint` (Task 4); `BudgetUsage` (Task 5); `AreaChart` de `components/charts/AreaChart.tsx`; `Category` de `lib/db/categories.ts`
- Produces:
  - `<GoalsEvolution points={GoalsMonthlyPoint[]} currency={Currency} />`
  - `<UpcomingAchievements items={Array<{ goal: GoalRow; progress: GoalProgress }>} currency={Currency} />`
  - `<CategoryLimits usages={BudgetUsage[]} categories={Category[]} currency={Currency} onEdit={(categoryId: string) => void} onAdd={() => void} />`
  - `<EchoRecommendations />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/metas/CategoryLimits.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CategoryLimits } from './CategoryLimits'
import type { Category } from '@/lib/db/categories'
import type { BudgetUsage } from '@/lib/finance/budgets'

function category(id: string, nome: string): Category {
  return {
    id,
    userId: 'user-1',
    nome,
    icone: '🍽️',
    cor: 'oklch(58% 0.16 25)',
    tipo: 'DESPESA',
    parentId: null,
  }
}

const CATEGORIES = [category('cat-1', 'Alimentação'), category('cat-2', 'Transporte')]

function usage(overrides: Partial<BudgetUsage> = {}): BudgetUsage {
  return {
    categoryId: overrides.categoryId ?? 'cat-1',
    limit: overrides.limit ?? 100_000,
    spent: overrides.spent ?? 40_000,
    usagePct: overrides.usagePct ?? 40,
    available: overrides.available ?? 60_000,
    exceeded: overrides.exceeded ?? false,
  }
}

const noop = () => {}

describe('CategoryLimits', () => {
  it('convida a definir o primeiro limite quando não há nenhum', () => {
    render(
      <CategoryLimits
        usages={[]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={noop}
        onAdd={noop}
      />,
    )

    expect(screen.getByText('Nenhum limite definido')).toBeInTheDocument()
  })

  it('mostra categoria, gasto e limite', () => {
    render(
      <CategoryLimits
        usages={[usage()]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={noop}
        onAdd={noop}
      />,
    )

    expect(screen.getByText('Alimentação')).toBeInTheDocument()
    expect(screen.getByText(/R\$ 400,00 de R\$ 1\.000,00/)).toBeInTheDocument()
  })

  it('sinaliza o estouro', () => {
    render(
      <CategoryLimits
        usages={[usage({ spent: 130_000, usagePct: 100, available: -30_000, exceeded: true })]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={noop}
        onAdd={noop}
      />,
    )

    expect(screen.getByText('estourou')).toBeInTheDocument()
  })

  it('chama onEdit com a categoria da linha', async () => {
    const onEdit = vi.fn()
    render(
      <CategoryLimits
        usages={[usage()]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={onEdit}
        onAdd={noop}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Editar limite de Alimentação' }))

    expect(onEdit).toHaveBeenCalledWith('cat-1')
  })

  it('ignora limite de categoria que não existe mais na lista', () => {
    render(
      <CategoryLimits
        usages={[usage({ categoryId: 'sumiu' })]}
        categories={CATEGORIES}
        currency="BRL"
        onEdit={noop}
        onAdd={noop}
      />,
    )

    expect(screen.getByText('Nenhum limite definido')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- CategoryLimits`
Expected: FAIL — "Failed to resolve import './CategoryLimits'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `app/(app)/metas/CategoryLimits.tsx`:

```tsx
'use client'

import { Card, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { BudgetUsage } from '@/lib/finance/budgets'
import type { Category } from '@/lib/db/categories'

/**
 * O design não desenha orçamento na tela de Metas (ver spec, decisão 9).
 * A linha com barra segue o padrão de CategoryBreakdown e CreditCardItem, em
 * vez de inventar vocabulário visual novo.
 */
export function CategoryLimits({
  usages,
  categories,
  currency,
  onEdit,
  onAdd,
}: {
  usages: BudgetUsage[]
  categories: Category[]
  currency: Currency
  onEdit: (categoryId: string) => void
  onAdd: () => void
}) {
  const byId = new Map(categories.map((category) => [category.id, category]))
  const rows = usages.flatMap((usage) => {
    const category = byId.get(usage.categoryId)
    return category ? [{ usage, category }] : []
  })

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <CardTitle>Limites por categoria</CardTitle>
        <Button variant="ghost" onClick={onAdd}>
          + Definir limite
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="py-6 text-center">
          <div className="text-[14px] font-semibold text-ink">Nenhum limite definido</div>
          <div className="mt-1.5 text-[13px] text-ink-soft">
            Defina um limite mensal para acompanhar quanto ainda dá para gastar.
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3.5">
          {rows.map(({ usage, category }) => (
            <div key={usage.categoryId} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <span aria-hidden>{category.icone}</span>
                  {category.nome}
                  {usage.exceeded && (
                    <span className="rounded-full bg-field px-1.75 py-0.25 text-[10.5px] font-semibold text-danger">
                      estourou
                    </span>
                  )}
                </div>
                <Button
                  variant="ghost"
                  aria-label={`Editar limite de ${category.nome}`}
                  onClick={() => onEdit(usage.categoryId)}
                >
                  Editar
                </Button>
              </div>

              <div className="h-1.5 rounded-sm bg-field">
                <div
                  data-testid={`limit-bar-${usage.categoryId}`}
                  className={`h-full rounded-sm ${usage.exceeded ? 'bg-danger' : 'bg-accent'}`}
                  style={{ width: `${usage.usagePct}%` }}
                />
              </div>

              <div className="text-[11.5px] text-ink-soft tabular-nums">
                {formatMoney(usage.spent, currency)} de {formatMoney(usage.limit, currency)} ·{' '}
                {usage.exceeded
                  ? `${formatMoney(-usage.available, currency)} acima do limite`
                  : `${formatMoney(usage.available, currency)} disponível`}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
```

Criar `app/(app)/metas/GoalsEvolution.tsx`:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'
import { AreaChart } from '@/components/charts/AreaChart'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { monthLabel } from '@/lib/finance/period'
import type { GoalsMonthlyPoint } from '@/lib/finance/goalSeries'

export function GoalsEvolution({
  points,
  currency,
}: {
  points: GoalsMonthlyPoint[]
  currency: Currency
}) {
  return (
    <Card>
      <CardTitle>Total acumulado — últimos 6 meses</CardTitle>
      <div className="mt-3.5">
        <AreaChart
          values={points.map((point) => point.total)}
          formatValue={(value) => formatMoney(value, currency)}
          pointLabel={(index) => monthLabel(points[index].month)}
          axisLabels={{
            left: points.length > 0 ? monthLabel(points[0].month) : '',
            right: points.length > 0 ? monthLabel(points[points.length - 1].month) : '',
          }}
          interactive
        />
      </div>
    </Card>
  )
}
```

Criar `app/(app)/metas/UpcomingAchievements.tsx`:

```tsx
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import { monthLabel } from '@/lib/finance/period'
import type { GoalProgress } from '@/lib/finance/goals'
import type { GoalRow } from '@/lib/db/goals'
import { goalColor } from './goalColors'

export function UpcomingAchievements({
  items,
  currency,
}: {
  items: Array<{ goal: GoalRow; progress: GoalProgress }>
  currency: Currency
}) {
  return (
    <div className="flex flex-col gap-3">
      {items.map(({ goal, progress }) => {
        const color = goalColor(goal.id)

        return (
          <Card key={goal.id}>
            <div className="flex items-center justify-between gap-2">
              <div className="truncate text-[13px] font-semibold text-ink">{goal.name}</div>
              <div className="text-[16px] font-bold tracking-[-0.01em]" style={{ color }}>
                {progress.pct}%
              </div>
            </div>

            <div className="mt-2 h-1.5 rounded-sm bg-field">
              <div
                className="h-full rounded-sm"
                style={{ width: `${Math.min(100, progress.pct)}%`, background: color }}
              />
            </div>

            <div className="mt-1.75 text-[11.5px] text-ink-soft">
              faltam {formatMoney(progress.remaining, currency)} · previsão{' '}
              {progress.forecast
                ? `${monthLabel(progress.forecast)}/${progress.forecast.getUTCFullYear()}`
                : '—'}
            </div>
          </Card>
        )
      })}
    </div>
  )
}
```

Criar `app/(app)/metas/EchoRecommendations.tsx`:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Placeholder desabilitado: recomendação sobre metas é insight, dono do
 * Sub-projeto 6. Mesmo padrão do EchoPanel (Dashboard) e do
 * EchoInsightsPanel (Cartões) — o layout do design fica fiel desde já.
 */
export function EchoRecommendations() {
  return (
    <Card className="opacity-60">
      <div
        role="group"
        aria-label="Recomendações do Echo"
        aria-disabled="true"
        className="flex items-center justify-between gap-2"
      >
        <CardTitle>Recomendações</CardTitle>
        <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold text-ink-faint">
          em breve
        </span>
      </div>

      <div className="mt-3 text-[13px] text-ink-soft">
        O Echo vai sugerir ajustes de aporte e de limite a partir do seu histórico.
      </div>
    </Card>
  )
}
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- CategoryLimits`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/metas/GoalsEvolution.tsx app/\(app\)/metas/UpcomingAchievements.tsx app/\(app\)/metas/CategoryLimits.tsx app/\(app\)/metas/CategoryLimits.test.tsx app/\(app\)/metas/EchoRecommendations.tsx
git commit -m "feat: adiciona evolução, próximas conquistas, limites e painel Echo desabilitado"
```

---

## Task 12: Os três modais

**Files:**
- Create: `app/(app)/metas/NewGoalModal.tsx`, `app/(app)/metas/ContributionModal.tsx`, `app/(app)/metas/BudgetLimitModal.tsx`
- Test: `app/(app)/metas/NewGoalModal.test.tsx`, `app/(app)/metas/ContributionModal.test.tsx`

**Interfaces:**
- Consumes: `addGoal`, `addGoalContribution`, `saveBudgetLimit` (Task 8); `Button`, `Input`; `parseMoney`
- Produces:
  - `<NewGoalModal open={boolean} onClose={() => void} currency={Currency} />`
  - `<ContributionModal open={boolean} onClose={() => void} goal={GoalRow | null} currency={Currency} today={Date} />`
  - `<BudgetLimitModal open={boolean} onClose={() => void} categories={Category[]} initialCategoryId={string | null} currency={Currency} />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/metas/NewGoalModal.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('./actions', () => ({ addGoal: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { addGoal } from './actions'
import { NewGoalModal } from './NewGoalModal'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(addGoal).mockResolvedValue({ ok: true })
})

describe('NewGoalModal', () => {
  it('não renderiza nada quando fechado', () => {
    render(<NewGoalModal open={false} onClose={() => {}} currency="BRL" />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('cria a meta e fecha', async () => {
    const onClose = vi.fn()
    render(<NewGoalModal open onClose={onClose} currency="BRL" />)

    fireEvent.change(screen.getByPlaceholderText('Ex: Reserva de emergência'), { target: { value: 'Viagem' } })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '12000,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar meta' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())

    expect(addGoal).toHaveBeenCalledWith({
      name: 'Viagem',
      targetAmount: '12000,00',
      deadline: '',
      currency: 'BRL',
    })
  })

  it('mostra o erro do servidor e não fecha', async () => {
    vi.mocked(addGoal).mockResolvedValue({ ok: false, error: 'Informe um valor maior que zero.' })
    const onClose = vi.fn()
    render(<NewGoalModal open onClose={onClose} currency="BRL" />)

    fireEvent.change(screen.getByPlaceholderText('Ex: Reserva de emergência'), { target: { value: 'Viagem' } })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '10,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar meta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Informe um valor maior que zero.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('valida nome vazio antes de chamar o servidor', async () => {
    render(<NewGoalModal open onClose={() => {}} currency="BRL" />)

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '100,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar meta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Informe um nome para a meta.')
    expect(addGoal).not.toHaveBeenCalled()
  })
})
```

Criar `app/(app)/metas/ContributionModal.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { GoalRow } from '@/lib/db/goals'

vi.mock('./actions', () => ({ addGoalContribution: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { addGoalContribution } from './actions'
import { ContributionModal } from './ContributionModal'

const GOAL: GoalRow = {
  id: 'goal-1',
  name: 'Reserva de emergência',
  icon: null,
  targetAmount: 600_000,
  currentAmount: 100_000,
  deadline: null,
  completed: false,
  createdAt: new Date('2026-01-01T00:00:00Z'),
}

const TODAY = new Date('2026-07-15T00:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(addGoalContribution).mockResolvedValue({ ok: true })
})

describe('ContributionModal', () => {
  it('não renderiza sem meta selecionada', () => {
    render(
      <ContributionModal open onClose={() => {}} goal={null} currency="BRL" today={TODAY} />,
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('mostra o nome da meta e usa hoje como data padrão', async () => {
    render(
      <ContributionModal open onClose={() => {}} goal={GOAL} currency="BRL" today={TODAY} />,
    )

    expect(screen.getByText(/Reserva de emergência/)).toBeInTheDocument()
    expect(screen.getByLabelText('Data')).toHaveValue('2026-07-15')
  })

  it('registra o aporte', async () => {
    const onClose = vi.fn()
    render(<ContributionModal open onClose={onClose} goal={GOAL} currency="BRL" today={TODAY} />)

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '500,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())

    expect(addGoalContribution).toHaveBeenCalledWith({
      goalId: 'goal-1',
      amount: '500,00',
      date: '2026-07-15',
      currency: 'BRL',
    })
  })

  it('mostra o erro do servidor e não fecha', async () => {
    vi.mocked(addGoalContribution).mockResolvedValue({
      ok: false,
      error: 'A data do aporte não pode ser futura.',
    })
    const onClose = vi.fn()
    render(<ContributionModal open onClose={onClose} goal={GOAL} currency="BRL" today={TODAY} />)

    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '500,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A data do aporte não pode ser futura.',
    )
    expect(onClose).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- metas/NewGoalModal metas/ContributionModal`
Expected: FAIL — "Failed to resolve import './NewGoalModal'"

- [ ] **Step 3: Escrever a implementação mínima**

Criar `app/(app)/metas/NewGoalModal.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { parseMoney, type Currency } from '@/lib/finance/money'
import { addGoal } from './actions'

/**
 * O design não tem botão de criar meta nem desenho de formulário (ver spec,
 * decisão 9) — este modal segue a linguagem visual do NewCardModal.
 */
export function NewGoalModal({
  open,
  onClose,
  currency,
}: {
  open: boolean
  onClose: () => void
  currency: Currency
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [targetAmount, setTargetAmount] = useState('')
  const [deadline, setDeadline] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!open) return null

  async function onSubmit() {
    setError(null)

    // Mesmas regras do schema no server (`actions.ts`), checadas aqui antes
    // pra dar feedback imediato sem round-trip — a validação obrigatória
    // continua sendo a do server.
    if (name.trim() === '') {
      setError('Informe um nome para a meta.')
      return
    }

    const parsed = parseMoney(targetAmount, currency)
    if (parsed === null || parsed <= 0) {
      setError('Informe um valor maior que zero.')
      return
    }

    setSubmitting(true)
    try {
      const result = await addGoal({ name, targetAmount, deadline, currency })

      if (!result.ok) {
        setError(result.error)
        return
      }

      router.refresh()
      onClose()
    } catch {
      setError('Não foi possível criar agora. Tente novamente.')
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
        aria-label="Nova meta"
        className="flex w-full max-w-120 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="text-base font-semibold text-ink-strong">Nova meta</div>

        <Input
          label="Nome"
          placeholder="Ex: Reserva de emergência"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Input
          label="Valor-alvo"
          placeholder="0,00"
          value={targetAmount}
          onChange={(event) => setTargetAmount(event.target.value)}
        />
        <Input
          label="Prazo (opcional)"
          type="month"
          value={deadline}
          onChange={(event) => setDeadline(event.target.value)}
        />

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
            {submitting ? 'Criando…' : 'Criar meta'}
          </Button>
        </div>
      </div>
    </div>
  )
}
```

Criar `app/(app)/metas/ContributionModal.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { parseMoney, type Currency } from '@/lib/finance/money'
import type { GoalRow } from '@/lib/db/goals'
import { addGoalContribution } from './actions'

/** `today` chega do servidor para o padrão do campo não depender do relógio do cliente. */
function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function ContributionModal({
  open,
  onClose,
  goal,
  currency,
  today,
}: {
  open: boolean
  onClose: () => void
  goal: GoalRow | null
  currency: Currency
  today: Date
}) {
  const router = useRouter()
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(isoDay(today))
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!open || goal === null) return null

  async function onSubmit() {
    setError(null)

    const parsed = parseMoney(amount, currency)
    if (parsed === null || parsed <= 0) {
      setError('Informe um valor maior que zero.')
      return
    }

    setSubmitting(true)
    try {
      const result = await addGoalContribution({
        goalId: goal!.id,
        amount,
        date,
        currency,
      })

      if (!result.ok) {
        setError(result.error)
        return
      }

      router.refresh()
      onClose()
    } catch {
      setError('Não foi possível registrar agora. Tente novamente.')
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
        aria-label="Registrar aporte"
        className="flex w-full max-w-120 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="text-base font-semibold text-ink-strong">Registrar aporte</div>
        <div className="text-[13px] text-ink-soft">Meta: {goal.name}</div>

        <Input
          label="Valor"
          placeholder="0,00"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        <Input
          label="Data"
          type="date"
          max={isoDay(today)}
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />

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
            {submitting ? 'Registrando…' : 'Registrar'}
          </Button>
        </div>
      </div>
    </div>
  )
}
```

Criar `app/(app)/metas/BudgetLimitModal.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { parseMoney, type Currency } from '@/lib/finance/money'
import type { Category } from '@/lib/db/categories'
import { saveBudgetLimit } from './actions'

export function BudgetLimitModal({
  open,
  onClose,
  categories,
  initialCategoryId,
  currency,
}: {
  open: boolean
  onClose: () => void
  categories: Category[]
  initialCategoryId: string | null
  currency: Currency
}) {
  const router = useRouter()
  const [categoryId, setCategoryId] = useState(initialCategoryId ?? categories[0]?.id ?? '')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!open) return null

  async function onSubmit() {
    setError(null)

    // Zero é legítimo aqui: equivale a remover o limite.
    const parsed = parseMoney(amount, currency)
    if (parsed === null || parsed < 0) {
      setError('Informe um valor válido.')
      return
    }

    setSubmitting(true)
    try {
      const result = await saveBudgetLimit({ categoryId, amount, currency })

      if (!result.ok) {
        setError(result.error)
        return
      }

      router.refresh()
      onClose()
    } catch {
      setError('Não foi possível salvar agora. Tente novamente.')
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
        aria-label="Definir limite"
        className="flex w-full max-w-120 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="text-base font-semibold text-ink-strong">Definir limite</div>

        <label className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-medium text-ink-soft">Categoria</span>
          <select
            aria-label="Categoria"
            className="rounded-control border border-line bg-field px-3 py-2.5 text-[13.5px] text-ink"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.nome}
              </option>
            ))}
          </select>
        </label>

        <Input
          label="Limite mensal"
          placeholder="0,00"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />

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
            {submitting ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `npm test -- metas/NewGoalModal metas/ContributionModal`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/metas/NewGoalModal.tsx app/\(app\)/metas/NewGoalModal.test.tsx app/\(app\)/metas/ContributionModal.tsx app/\(app\)/metas/ContributionModal.test.tsx app/\(app\)/metas/BudgetLimitModal.tsx
git commit -m "feat: adiciona os modais de nova meta, aporte e limite"
```

---

## Task 13: A tela de Metas

**Files:**
- Create: `app/(app)/metas/MetasView.tsx`
- Modify: `app/(app)/metas/page.tsx` (hoje só um `<EmConstrucao />`)

**Interfaces:**
- Consumes: tudo das Tasks 2–12
- Produces: rota `/metas` funcional

- [ ] **Step 1: Escrever a composição da página**

Substituir `app/(app)/metas/page.tsx` por:

```tsx
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { listCategories } from '@/lib/db/categories'
import { listGoals, listContributions } from '@/lib/db/goals'
import { currentBudgetLimits } from '@/lib/db/budgets'
import { findTransactionsInRange } from '@/lib/db/reports'
import { todayLocal } from '@/lib/utils/todayLocal'
import { startOfMonth, endOfMonth, lastNMonths } from '@/lib/finance/period'
import { computeGoalProgress, computeGoalsOverview } from '@/lib/finance/goals'
import { computeGoalsSeries } from '@/lib/finance/goalSeries'
import { computeBudgetUsage } from '@/lib/finance/budgets'
import { MetasView } from './MetasView'

const SERIES_MONTHS = 6
/** Quantas metas aparecem em "Próximas conquistas", como no design. */
const TOP_GOALS = 2

export default async function MetasPage() {
  const session = (await auth())!
  const userId = session.user!.id!

  const today = todayLocal()
  const currentMonth = startOfMonth(today)
  const seriesStart = lastNMonths(today, SERIES_MONTHS)[0]

  const [goals, contributions, limits, categories, transactions, profile] = await Promise.all([
    listGoals(userId),
    // A janela da série é a mesma que a reconstrução para trás precisa.
    listContributions(userId, seriesStart),
    currentBudgetLimits(userId, currentMonth),
    listCategories(userId),
    findTransactionsInRange(userId, currentMonth, endOfMonth(today)),
    getProfile(userId),
  ])

  const goalInputs = goals.map((goal) => ({
    id: goal.id,
    name: goal.name,
    targetAmount: goal.targetAmount,
    currentAmount: goal.currentAmount,
    deadline: goal.deadline,
    completed: goal.completed,
    createdAt: goal.createdAt,
  }))

  const progresses = goalInputs.map((goal) => computeGoalProgress(goal, contributions, today))
  const progressById = Object.fromEntries(progresses.map((p) => [p.goalId, p]))
  const overview = computeGoalsOverview(goalInputs, progresses)

  const totalSaved = goals.reduce((sum, goal) => sum + goal.currentAmount, 0)
  const series = computeGoalsSeries(totalSaved, contributions, today, SERIES_MONTHS)

  const usages = computeBudgetUsage(
    limits.map((limit) => ({ categoryId: limit.categoryId, monthlyAmount: limit.monthlyAmount })),
    transactions,
  )

  const topGoals = goals
    .filter((goal) => progressById[goal.id].status !== 'concluida')
    .sort((a, b) => progressById[b.id].pct - progressById[a.id].pct)
    .slice(0, TOP_GOALS)
    .map((goal) => ({ goal, progress: progressById[goal.id] }))

  const nextAchievementName = overview.nextAchievement
    ? (goals.find((goal) => goal.id === overview.nextAchievement!.goalId)?.name ?? null)
    : null

  return (
    <MetasView
      nomeUsuario={profile!.nome}
      email={session.user!.email ?? ''}
      currency={profile!.moedaBase}
      today={today}
      goals={goals}
      progressById={progressById}
      overview={overview}
      nextAchievementName={nextAchievementName}
      series={series}
      topGoals={topGoals}
      usages={usages}
      categories={categories.filter((category) => category.tipo === 'DESPESA')}
    />
  )
}
```

- [ ] **Step 2: Escrever o componente de visualização**

Criar `app/(app)/metas/MetasView.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { Button } from '@/components/ui/Button'
import { Card, CardEyebrow } from '@/components/ui/Card'
import type { Currency } from '@/lib/finance/money'
import type { GoalProgress, GoalsOverview } from '@/lib/finance/goals'
import type { GoalsMonthlyPoint } from '@/lib/finance/goalSeries'
import type { BudgetUsage } from '@/lib/finance/budgets'
import type { GoalRow } from '@/lib/db/goals'
import type { Category } from '@/lib/db/categories'
import { GoalsSummary } from './GoalsSummary'
import { GoalItem } from './GoalItem'
import { GoalsEvolution } from './GoalsEvolution'
import { UpcomingAchievements } from './UpcomingAchievements'
import { CategoryLimits } from './CategoryLimits'
import { EchoRecommendations } from './EchoRecommendations'
import { NewGoalModal } from './NewGoalModal'
import { ContributionModal } from './ContributionModal'
import { BudgetLimitModal } from './BudgetLimitModal'
import { finishGoal } from './actions'

export function MetasView({
  nomeUsuario,
  email,
  currency,
  today,
  goals,
  progressById,
  overview,
  nextAchievementName,
  series,
  topGoals,
  usages,
  categories,
}: {
  nomeUsuario: string
  email: string
  currency: Currency
  today: Date
  goals: GoalRow[]
  progressById: Record<string, GoalProgress>
  overview: GoalsOverview
  nextAchievementName: string | null
  series: GoalsMonthlyPoint[]
  topGoals: Array<{ goal: GoalRow; progress: GoalProgress }>
  usages: BudgetUsage[]
  categories: Category[]
}) {
  const [newGoalOpen, setNewGoalOpen] = useState(false)
  const [contributionGoal, setContributionGoal] = useState<GoalRow | null>(null)
  const [limitOpen, setLimitOpen] = useState(false)
  const [limitCategoryId, setLimitCategoryId] = useState<string | null>(null)

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Metas"
        subtitulo="Seu centro de planejamento financeiro"
        nomeUsuario={nomeUsuario}
        email={email}
        acoes={
          <Button variant="secondary" onClick={() => setNewGoalOpen(true)}>
            + Nova meta
          </Button>
        }
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>Resumo geral</CardEyebrow>
        <GoalsSummary
          overview={overview}
          nextAchievementName={nextAchievementName}
          currency={currency}
        />
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Suas metas</CardEyebrow>
        {goals.length === 0 ? (
          <Card>
            <div className="py-8 text-center">
              <div className="text-[15px] font-semibold text-ink">Nenhuma meta ainda</div>
              <div className="mt-1.5 text-[13px] text-ink-soft">
                Crie uma meta para acompanhar quanto já guardou e quando vai chegar lá.
              </div>
              <div className="mt-4 flex justify-center">
                <Button onClick={() => setNewGoalOpen(true)}>Criar meta</Button>
              </div>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-4.5">
            {goals.map((goal) => (
              <GoalItem
                key={goal.id}
                goal={goal}
                progress={progressById[goal.id]}
                currency={currency}
                onContribute={() => setContributionGoal(goal)}
                // `revalidatePath('/metas')` na própria ação já redesenha a
                // tela; o void evita promessa solta no handler.
                onComplete={() => void finishGoal(goal.id)}
              />
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <section className="flex flex-col gap-3">
          <CardEyebrow>Evolução das metas</CardEyebrow>
          <GoalsEvolution points={series} currency={currency} />
        </section>

        <section className="flex flex-col gap-4">
          {topGoals.length > 0 && (
            <div className="flex flex-col gap-3">
              <CardEyebrow>Próximas conquistas</CardEyebrow>
              <UpcomingAchievements items={topGoals} currency={currency} />
            </div>
          )}

          <div className="flex flex-col gap-3">
            <CardEyebrow>Recomendações</CardEyebrow>
            <EchoRecommendations />
          </div>
        </section>
      </div>

      <section className="flex flex-col gap-3 pb-2.5">
        <CardEyebrow>Orçamento</CardEyebrow>
        <CategoryLimits
          usages={usages}
          categories={categories}
          currency={currency}
          onEdit={(categoryId) => {
            setLimitCategoryId(categoryId)
            setLimitOpen(true)
          }}
          onAdd={() => {
            setLimitCategoryId(null)
            setLimitOpen(true)
          }}
        />
      </section>

      <NewGoalModal
        open={newGoalOpen}
        onClose={() => setNewGoalOpen(false)}
        currency={currency}
      />
      <ContributionModal
        open={contributionGoal !== null}
        onClose={() => setContributionGoal(null)}
        goal={contributionGoal}
        currency={currency}
        today={today}
      />
      <BudgetLimitModal
        // A key força o estado interno a reiniciar quando a categoria muda —
        // sem isso, o select ficaria preso na categoria da abertura anterior.
        key={limitCategoryId ?? 'nova'}
        open={limitOpen}
        onClose={() => setLimitOpen(false)}
        categories={categories}
        initialCategoryId={limitCategoryId}
        currency={currency}
      />
    </div>
  )
}
```

- [ ] **Step 3: Verificar tipos e lint**

Run: `npm run typecheck && npm run lint`
Expected: sem erros.

- [ ] **Step 4: Rodar a suíte inteira**

Run: `npm test`
Expected: PASS — nenhuma regressão nos 464 testes que já existiam.

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/metas/page.tsx app/\(app\)/metas/MetasView.tsx
git commit -m "feat: monta a tela de Metas com progresso, evolução e limites"
```

---

## Task 14: Ligar o card "Orçamento do mês" do Dashboard

**Files:**
- Modify: `app/(app)/dashboard/BudgetCard.tsx`
- Modify: `app/(app)/dashboard/page.tsx`
- Test: `app/(app)/dashboard/BudgetCard.test.tsx`

**Interfaces:**
- Consumes: `computeBudgetUsage`, `computeBudgetTotals` (Task 5); `currentBudgetLimits` (Task 7)
- Produces: `<BudgetCard totals={BudgetTotals} currency={Currency} hasLimits={boolean} />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/dashboard/BudgetCard.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BudgetCard } from './BudgetCard'
import type { BudgetTotals } from '@/lib/finance/budgets'

function totals(overrides: Partial<BudgetTotals> = {}): BudgetTotals {
  return {
    limit: overrides.limit ?? 200_000,
    spent: overrides.spent ?? 80_000,
    available: overrides.available ?? 120_000,
    usagePct: overrides.usagePct ?? 40,
    exceeded: overrides.exceeded ?? false,
  }
}

describe('BudgetCard', () => {
  it('convida a definir um limite quando não há nenhum', () => {
    render(
      <BudgetCard
        totals={totals({ limit: 0, spent: 0, available: 0, usagePct: 0 })}
        currency="BRL"
        hasLimits={false}
      />,
    )

    expect(screen.getByRole('link', { name: /definir um limite/i })).toHaveAttribute(
      'href',
      '/metas',
    )
    expect(screen.queryByText('em breve')).not.toBeInTheDocument()
  })

  it('mostra gasto, disponível e limite', () => {
    render(<BudgetCard totals={totals()} currency="BRL" hasLimits />)

    expect(screen.getByText('R$ 800,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 1.200,00')).toBeInTheDocument()
    expect(screen.getByText('de R$ 2.000,00')).toBeInTheDocument()
    expect(screen.getByText(/40% usado/)).toBeInTheDocument()
  })

  it('sinaliza o estouro', () => {
    render(
      <BudgetCard
        totals={totals({ spent: 260_000, available: -60_000, usagePct: 100, exceeded: true })}
        currency="BRL"
        hasLimits
      />,
    )

    expect(screen.getByText(/R\$ 600,00 acima do limite/)).toBeInTheDocument()
    expect(screen.getByTestId('budget-bar')).toHaveStyle({ width: '100%' })
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- BudgetCard`
Expected: FAIL — o componente atual não aceita props.

- [ ] **Step 3: Reescrever o componente**

Substituir `app/(app)/dashboard/BudgetCard.tsx` por:

```tsx
import Link from 'next/link'
import { Card } from '@/components/ui/Card'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { BudgetTotals } from '@/lib/finance/budgets'

/**
 * Só entram no total as categorias que têm limite (ver spec, decisão 7):
 * somar o gasto de todas contra um limite parcial faria o "Disponível"
 * mentir.
 */
export function BudgetCard({
  totals,
  currency,
  hasLimits,
}: {
  totals: BudgetTotals
  currency: Currency
  hasLimits: boolean
}) {
  if (!hasLimits) {
    return (
      <Card>
        <div className="text-[12.5px] font-medium text-ink-soft">Orçamento do mês</div>
        <div className="mt-3 text-[13px] text-ink-soft">
          Você ainda não tem limites.{' '}
          <Link href="/metas" className="font-semibold text-accent">
            Definir um limite
          </Link>{' '}
          para acompanhar quanto ainda dá para gastar.
        </div>
      </Card>
    )
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[12.5px] font-medium text-ink-soft">Orçamento do mês</div>
        <div className="text-[12px] text-ink-soft">de {formatMoney(totals.limit, currency)}</div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-6">
        <div>
          <div className="text-[11.5px] text-ink-soft">Gasto</div>
          <div className="text-[22px] font-bold tracking-[-0.01em] text-ink-strong tabular-nums">
            {formatMoney(totals.spent, currency)}
          </div>
        </div>
        <div>
          <div className={`text-[11.5px] ${totals.exceeded ? 'text-danger' : 'text-success'}`}>
            {totals.exceeded ? 'Acima do limite' : 'Disponível'}
          </div>
          <div
            className={`text-[22px] font-bold tracking-[-0.01em] tabular-nums ${totals.exceeded ? 'text-danger' : 'text-success'}`}
          >
            {formatMoney(Math.abs(totals.available), currency)}
          </div>
        </div>
      </div>

      <div className="mt-3.5 h-1.5 overflow-hidden rounded-sm bg-field">
        <div
          data-testid="budget-bar"
          className={`h-full rounded-sm ${totals.exceeded ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${totals.usagePct}%` }}
        />
      </div>

      <div className="mt-1.75 text-[12px] text-ink-soft">
        {totals.usagePct}% usado
        {totals.exceeded
          ? ` · ${formatMoney(-totals.available, currency)} acima do limite`
          : ' — livre até o fim do mês'}
      </div>
    </Card>
  )
}
```

- [ ] **Step 4: Ligar a página do Dashboard**

Em `app/(app)/dashboard/page.tsx`, acrescentar os imports:

```ts
import { currentBudgetLimits } from '@/lib/db/budgets'
import { computeBudgetUsage, computeBudgetTotals } from '@/lib/finance/budgets'
```

Acrescentar `currentBudgetLimits(userId, currentMonth)` ao `Promise.all` existente:

```ts
const [transactions, accounts, categories, profile, budgetLimits] = await Promise.all([
  findTransactionsInRange(userId, previousMonthDate, endOfMonth(today)),
  findAccountBalances(userId),
  listCategories(userId),
  getProfile(userId),
  currentBudgetLimits(userId, currentMonth),
])
```

Calcular os totais depois de `currentMonthTx` já existir:

```ts
// Só as transações do mês corrente entram no orçamento do mês.
const budgetUsages = computeBudgetUsage(
  budgetLimits.map((limit) => ({
    categoryId: limit.categoryId,
    monthlyAmount: limit.monthlyAmount,
  })),
  currentMonthTx,
)
const budgetTotals = computeBudgetTotals(budgetUsages)
```

E trocar `<BudgetCard />` por:

```tsx
<BudgetCard
  totals={budgetTotals}
  currency={currency}
  hasLimits={budgetUsages.length > 0}
/>
```

- [ ] **Step 5: Rodar os testes e verificar tipos**

Run: `npm test -- BudgetCard && npm run typecheck && npm run lint`
Expected: PASS, sem erros.

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/dashboard/BudgetCard.tsx app/\(app\)/dashboard/BudgetCard.test.tsx app/\(app\)/dashboard/page.tsx
git commit -m "feat: liga o card Orçamento do mês do Dashboard ao Budget"
```

---

## Task 15: E2E de Metas e orçamento

**Files:**
- Create: `e2e/metas.spec.ts`

**Interfaces:**
- Consumes: a aplicação inteira

- [ ] **Step 1: Escrever o teste E2E**

Criar `e2e/metas.spec.ts`:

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
  return `teste-metas-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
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

test('cria a primeira meta e registra um aporte', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  await page.goto('/metas')
  await expect(page.getByText('Nenhuma meta ainda')).toBeVisible()

  await page.getByRole('button', { name: '+ Nova meta' }).click()
  const novaMeta = page.getByRole('dialog', { name: 'Nova meta' })
  await novaMeta.getByPlaceholder('Ex: Reserva de emergência').fill('Viagem para o Chile')
  await novaMeta.getByPlaceholder('0,00').fill('12000,00')
  await novaMeta.getByRole('button', { name: 'Criar meta' }).click()

  await expect(page.getByText('Viagem para o Chile')).toBeVisible()
  // Meta recém-criada não tem aporte nenhum: nasce sem ritmo e sem previsão.
  await expect(page.getByText('sem ritmo')).toBeVisible()
  await expect(page.getByText('Previsão: —')).toBeVisible()

  await page.getByRole('button', { name: 'Registrar aporte' }).click()
  const aporte = page.getByRole('dialog', { name: 'Registrar aporte' })
  await aporte.getByPlaceholder('0,00').fill('3000,00')
  await aporte.getByRole('button', { name: 'Registrar' }).click()

  await expect(page.getByText('R$ 3.000,00')).toBeVisible()
  await expect(page.getByText(/25% concluído/)).toBeVisible()
  await expect(page.getByText(/faltam R\$ 9\.000,00/)).toBeVisible()
})

test('definir um limite tira o card de orçamento do estado vazio', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  await page.goto('/dashboard')
  await expect(page.getByRole('link', { name: /definir um limite/i })).toBeVisible()

  await page.goto('/metas')
  await expect(page.getByText('Nenhum limite definido')).toBeVisible()

  await page.getByRole('button', { name: '+ Definir limite' }).click()
  const limite = page.getByRole('dialog', { name: 'Definir limite' })
  await limite.getByLabel('Categoria').selectOption({ label: 'Alimentação' })
  await limite.getByPlaceholder('0,00').fill('800,00')
  await limite.getByRole('button', { name: 'Salvar' }).click()

  await expect(page.getByText('Nenhum limite definido')).toHaveCount(0)
  await expect(page.getByText(/R\$ 0,00 de R\$ 800,00/)).toBeVisible()

  await page.goto('/dashboard')
  await expect(page.getByRole('link', { name: /definir um limite/i })).toHaveCount(0)
  await expect(page.getByText('de R$ 800,00')).toBeVisible()
  await expect(page.getByText(/0% usado/)).toBeVisible()
})
```

- [ ] **Step 2: Rodar o E2E**

Run: `npm run test:e2e -- metas`
Expected: PASS — dois testes.

- [ ] **Step 3: Rodar a suíte inteira antes de fechar**

Run: `npm test && npm run typecheck && npm run lint && npm run build`
Expected: tudo verde.

- [ ] **Step 4: Commit**

```bash
git add e2e/metas.spec.ts
git commit -m "test: adiciona E2E de Metas e orçamento"
```
