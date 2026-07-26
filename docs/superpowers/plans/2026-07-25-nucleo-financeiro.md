# Núcleo financeiro (Sub-projeto 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tirar as telas Contas e Transações do estado "em construção", entregando listagem/busca/filtros e o fluxo de lançar uma nova transação, sobre o schema que a Fundação já criou.

**Architecture:** Server Components (`app/(app)/contas/page.tsx`, `app/(app)/transacoes/page.tsx`) leem via `lib/db/`. Busca e filtros de transações são client-side sobre a lista já carregada (volume pessoal não justifica paginação no servidor ainda). Mutação (criar transação, recategorizar) via Server Actions em `app/(app)/transacoes/actions.ts`, seguindo o padrão já estabelecido em `app/(onboarding)/actions.ts`: a Action confere sessão, valida com zod, chama `lib/db/`, e faz `revalidatePath`.

**Tech Stack:** Next.js (App Router), React 19, TypeScript strict, Prisma, Vitest + Testing Library, Playwright. Nada disso muda em relação à Fundação.

## Global Constraints

- Valores monetários são inteiros em centavos (`Int`), nunca ponto flutuante. Toda aritmética passa por `lib/finance/money.ts`.
- Sem conversão de câmbio. Cada conta exibe sua própria moeda.
- `Transaction` pertence a uma `Account` OU a um `CreditCard`, nunca aos dois — já garantido por `CHECK` no banco (Fundação).
- `lib/finance/` não importa React nem Prisma. Funções puras sobre tipos de domínio.
- Componentes nunca chamam Prisma direto. Passam por `lib/db/`.
- TypeScript em modo `strict`. Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- Toda entidade de domínio tem `userId` com índice.
- Idioma da interface: português do Brasil.

Referência de design: `claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782`, arquivo `Dashboard v2.dc.html`. Spec completa em `docs/superpowers/specs/2026-07-25-nucleo-financeiro-design.md`.

---

## Estrutura de arquivos

```
lib/
  db/
    accounts.ts              listAccounts(userId)
    categories.ts            listCategories(userId)
    transactions.ts          listTransactions, createTransaction, recategorize
  finance/
    transactions.ts          computeTotals, isSameMonth, groupByDate, filterTransactions
    transactions.test.ts

prisma/
  seed.ts                    popula conta, cartão, categorias e transações de teste

app/(app)/
  contas/
    page.tsx                 Server Component — resumo + lista de contas
  transacoes/
    page.tsx                 Server Component — busca dados, delega a TransacoesView
    actions.ts                Server Actions: criarTransacao, recategorizarTransacao
    actions.test.ts
    TransacoesView.tsx        Client Component — filtros, busca, lista, recategorização
    TransacoesView.test.tsx
    NovaTransacaoModal.tsx    Client Component — formulário de nova transação
    NovaTransacaoModal.test.tsx

e2e/
  nucleo-financeiro.spec.ts
```

---

## Task 1: Consultas de leitura em `lib/db/`

**Files:**
- Create: `lib/db/accounts.ts`, `lib/db/categories.ts`, `lib/db/transactions.ts`

**Interfaces:**
- Consumes: `prisma` de `lib/db/client.ts` (já existe)
- Produces:
  - `listAccounts(userId: string): Promise<ContaComCartoes[]>` e o tipo `ContaComCartoes`
  - `listCategories(userId: string): Promise<Category[]>` (tipo `Category` reexportado de `@prisma/client`)
  - `listTransactions(userId: string): Promise<TransacaoComRelacoes[]>` e o tipo `TransacaoComRelacoes`
  - `createTransaction(data: NovaTransacao): Promise<Transaction>`
  - `recategorize(id: string, userId: string, categoryId: string): Promise<boolean>`

- [ ] **Step 1: Criar `lib/db/accounts.ts`**

```ts
import type { Prisma } from '@prisma/client'
import { prisma } from './client'

const INCLUDE = {
  creditCards: { where: { arquivado: false } },
} satisfies Prisma.AccountInclude

export type ContaComCartoes = Prisma.AccountGetPayload<{ include: typeof INCLUDE }>

export function listAccounts(userId: string): Promise<ContaComCartoes[]> {
  return prisma.account.findMany({
    where: { userId, arquivada: false },
    include: INCLUDE,
    orderBy: { criadoEm: 'asc' },
  })
}
```

- [ ] **Step 2: Criar `lib/db/categories.ts`**

```ts
import type { Category } from '@prisma/client'
import { prisma } from './client'

export type { Category }

export function listCategories(userId: string): Promise<Category[]> {
  return prisma.category.findMany({
    where: { userId },
    orderBy: { nome: 'asc' },
  })
}
```

- [ ] **Step 3: Criar `lib/db/transactions.ts`**

```ts
import type { Prisma } from '@prisma/client'
import { prisma } from './client'

const INCLUDE = {
  category: true,
  account: true,
  creditCard: { include: { account: true } },
} satisfies Prisma.TransactionInclude

export type TransacaoComRelacoes = Prisma.TransactionGetPayload<{ include: typeof INCLUDE }>

export function listTransactions(userId: string): Promise<TransacaoComRelacoes[]> {
  return prisma.transaction.findMany({
    where: { userId },
    include: INCLUDE,
    orderBy: { data: 'desc' },
  })
}

type NovaTransacao = Pick<
  Prisma.TransactionUncheckedCreateInput,
  'userId' | 'descricao' | 'valor' | 'data' | 'tipo' | 'categoryId' | 'accountId' | 'creditCardId'
>

/**
 * `accountId`/`creditCardId`/`categoryId` vêm do chamador — sem checar que
 * pertencem a `userId`, um usuário autenticado poderia, chamando a Server
 * Action direto (fora da UI), vincular a própria transação a uma conta ou
 * categoria de outro usuário e enxergar os dados dela (nome, cor,
 * instituição) através da própria listagem. `count` em vez de `findFirst`
 * porque só o pertencimento importa aqui, não o registro em si.
 */
export async function createTransaction(data: NovaTransacao) {
  if (data.categoryId) {
    const categoria = await prisma.category.count({
      where: { id: data.categoryId, userId: data.userId },
    })
    if (categoria === 0) throw new Error('Categoria não encontrada.')
  }
  if (data.accountId) {
    const conta = await prisma.account.count({
      where: { id: data.accountId, userId: data.userId },
    })
    if (conta === 0) throw new Error('Conta não encontrada.')
  }
  if (data.creditCardId) {
    const cartao = await prisma.creditCard.count({
      where: { id: data.creditCardId, userId: data.userId },
    })
    if (cartao === 0) throw new Error('Cartão não encontrado.')
  }

  return prisma.transaction.create({ data })
}

/**
 * `updateMany` com `id` e `userId` no where, não `update` por `id` sozinho —
 * garante que um usuário não recategorize a transação de outro só porque
 * adivinhou o id. A checagem de posse da categoria é a mesma razão de
 * `createTransaction`.
 */
export async function recategorize(
  id: string,
  userId: string,
  categoryId: string,
): Promise<boolean> {
  const categoria = await prisma.category.count({ where: { id: categoryId, userId } })
  if (categoria === 0) return false

  const resultado = await prisma.transaction.updateMany({
    where: { id, userId },
    data: { categoryId },
  })
  return resultado.count > 0
}
```

- [ ] **Step 4: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add lib/db/accounts.ts lib/db/categories.ts lib/db/transactions.ts
git commit -m "feat: adiciona consultas de contas, categorias e transações"
```

---

## Task 2: Regras puras de transações (`lib/finance/transactions.ts`)

**Files:**
- Create: `lib/finance/transactions.ts`
- Test: `lib/finance/transactions.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `type TransacaoFiltravel`, `type Totais`, `type GrupoPorData<T>`, `type FiltroConta`, `type Filtros`
  - `FILTROS_VAZIOS: Filtros`
  - `computeTotals(transacoes): Totais`
  - `isSameMonth(data: Date, referencia: Date): boolean`
  - `groupByDate<T extends {data: Date}>(transacoes: T[], hoje: Date): GrupoPorData<T>[]`
  - `filterTransactions<T extends TransacaoFiltravel>(transacoes: T[], filtros: Filtros): T[]`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/transactions.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import {
  computeTotals,
  isSameMonth,
  groupByDate,
  filterTransactions,
  FILTROS_VAZIOS,
  type TransacaoFiltravel,
} from './transactions'

function tx(overrides: Partial<TransacaoFiltravel> = {}): TransacaoFiltravel {
  return {
    id: overrides.id ?? 'tx1',
    descricao: overrides.descricao ?? 'Compra',
    valor: overrides.valor ?? 1000,
    data: overrides.data ?? new Date('2026-07-20'),
    tipo: overrides.tipo ?? 'DESPESA',
    categoryId: overrides.categoryId ?? null,
    accountId: overrides.accountId ?? null,
    creditCardId: overrides.creditCardId ?? null,
  }
}

describe('computeTotals', () => {
  it('soma receitas e despesas separadamente', () => {
    const totais = computeTotals([
      tx({ tipo: 'RECEITA', valor: 5000 }),
      tx({ tipo: 'DESPESA', valor: 2000 }),
      tx({ tipo: 'DESPESA', valor: 500 }),
    ])
    expect(totais).toEqual({ totalIn: 5000, totalOut: 2500, net: 2500 })
  })

  it('ignora transferências', () => {
    const totais = computeTotals([tx({ tipo: 'TRANSFERENCIA', valor: 9999 })])
    expect(totais).toEqual({ totalIn: 0, totalOut: 0, net: 0 })
  })

  it('retorna zero para lista vazia', () => {
    expect(computeTotals([])).toEqual({ totalIn: 0, totalOut: 0, net: 0 })
  })
})

describe('isSameMonth', () => {
  it('reconhece datas no mesmo mês e ano', () => {
    expect(isSameMonth(new Date('2026-07-05'), new Date('2026-07-20'))).toBe(true)
  })

  it('rejeita mês diferente', () => {
    expect(isSameMonth(new Date('2026-06-30'), new Date('2026-07-01'))).toBe(false)
  })

  it('rejeita ano diferente no mesmo mês', () => {
    expect(isSameMonth(new Date('2025-07-05'), new Date('2026-07-05'))).toBe(false)
  })
})

describe('groupByDate', () => {
  // Datas só-de-calendário ("YYYY-MM-DD") são sempre UTC — por isso `hoje`
  // também é construído assim, nunca com `new Date()` puro, senão a
  // comparação de dia depende do fuso horário de quem roda o teste.
  const hoje = new Date('2026-07-25')

  it('rotula o dia de hoje', () => {
    const grupos = groupByDate([tx({ data: new Date('2026-07-25') })], hoje)
    expect(grupos[0].dateLabel).toBe('Hoje')
  })

  it('rotula o dia anterior como Ontem', () => {
    const grupos = groupByDate([tx({ data: new Date('2026-07-24') })], hoje)
    expect(grupos[0].dateLabel).toBe('Ontem')
  })

  it('formata datas mais antigas por extenso', () => {
    const grupos = groupByDate([tx({ data: new Date('2026-07-10') })], hoje)
    expect(grupos[0].dateLabel).toBe('10 de julho')
  })

  it('inclui o ano quando é diferente do ano corrente', () => {
    const grupos = groupByDate([tx({ data: new Date('2025-12-24') })], hoje)
    expect(grupos[0].dateLabel).toBe('24 de dezembro de 2025')
  })

  it('agrupa transações do mesmo dia juntas', () => {
    const grupos = groupByDate(
      [
        tx({ id: 'a', data: new Date('2026-07-25') }),
        tx({ id: 'b', data: new Date('2026-07-25') }),
      ],
      hoje,
    )
    expect(grupos).toHaveLength(1)
    expect(grupos[0].items).toHaveLength(2)
  })

  it('ordena grupos do mais recente para o mais antigo', () => {
    const grupos = groupByDate(
      [tx({ data: new Date('2026-07-10') }), tx({ data: new Date('2026-07-25') })],
      hoje,
    )
    expect(grupos[0].dateLabel).toBe('Hoje')
    expect(grupos[1].dateLabel).toBe('10 de julho')
  })
})

describe('filterTransactions', () => {
  const base = [
    tx({
      id: 'a',
      descricao: 'Mercado Extra',
      categoryId: 'cat-alimentacao',
      accountId: 'acc-1',
      tipo: 'DESPESA',
    }),
    tx({
      id: 'b',
      descricao: 'Salário',
      categoryId: 'cat-salario',
      accountId: 'acc-1',
      tipo: 'RECEITA',
    }),
    tx({
      id: 'c',
      descricao: 'Uber',
      categoryId: 'cat-transporte',
      creditCardId: 'card-1',
      tipo: 'DESPESA',
    }),
  ]

  it('sem filtro retorna tudo', () => {
    expect(filterTransactions(base, FILTROS_VAZIOS)).toHaveLength(3)
  })

  it('filtra por busca na descrição, sem diferenciar maiúsculas', () => {
    const resultado = filterTransactions(base, { ...FILTROS_VAZIOS, busca: 'mercado' })
    expect(resultado.map((t) => t.id)).toEqual(['a'])
  })

  it('filtra por categoria', () => {
    const resultado = filterTransactions(base, {
      ...FILTROS_VAZIOS,
      categoryId: 'cat-transporte',
    })
    expect(resultado.map((t) => t.id)).toEqual(['c'])
  })

  it('filtra por tipo', () => {
    const resultado = filterTransactions(base, { ...FILTROS_VAZIOS, tipoTransacao: 'RECEITA' })
    expect(resultado.map((t) => t.id)).toEqual(['b'])
  })

  it('filtra por conta', () => {
    const resultado = filterTransactions(base, {
      ...FILTROS_VAZIOS,
      conta: { tipo: 'conta', accountId: 'acc-1' },
    })
    expect(resultado.map((t) => t.id).sort()).toEqual(['a', 'b'])
  })

  it('filtra por cartão', () => {
    const resultado = filterTransactions(base, {
      ...FILTROS_VAZIOS,
      conta: { tipo: 'cartao', creditCardId: 'card-1' },
    })
    expect(resultado.map((t) => t.id)).toEqual(['c'])
  })

  it('combina múltiplos filtros', () => {
    const resultado = filterTransactions(base, {
      ...FILTROS_VAZIOS,
      tipoTransacao: 'DESPESA',
      conta: { tipo: 'conta', accountId: 'acc-1' },
    })
    expect(resultado.map((t) => t.id)).toEqual(['a'])
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- transactions`
Expected: FAIL — "Failed to resolve import './transactions'"

- [ ] **Step 3: Implementar `lib/finance/transactions.ts`**

```ts
export type TipoTransacao = 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA'

export interface TransacaoFiltravel {
  id: string
  descricao: string
  valor: number
  data: Date
  tipo: TipoTransacao
  categoryId: string | null
  accountId: string | null
  creditCardId: string | null
}

export interface Totais {
  totalIn: number
  totalOut: number
  net: number
}

export function computeTotals(transacoes: Pick<TransacaoFiltravel, 'valor' | 'tipo'>[]): Totais {
  let totalIn = 0
  let totalOut = 0
  for (const t of transacoes) {
    if (t.tipo === 'RECEITA') totalIn += t.valor
    if (t.tipo === 'DESPESA') totalOut += t.valor
  }
  return { totalIn, totalOut, net: totalIn - totalOut }
}

// Getters UTC pelo mesmo motivo de inicioDoDia logo abaixo: data e
// referencia chegam como meia-noite UTC, e getters locais deslocariam o
// mês em fusos negativos como o do Brasil bem no primeiro dia do mês.
export function isSameMonth(data: Date, referencia: Date): boolean {
  return (
    data.getUTCFullYear() === referencia.getUTCFullYear() &&
    data.getUTCMonth() === referencia.getUTCMonth()
  )
}

export interface GrupoPorData<T> {
  dateLabel: string
  items: T[]
}

/**
 * Usa getters UTC, não locais — `data` sempre chega aqui como meia-noite
 * UTC (vem de um input `<input type="date">` ou de uma string "YYYY-MM-DD"
 * do seed). Getters locais deslocariam o dia em fusos negativos como o do
 * Brasil, um bug do mesmo tipo que `parseMoney` evita para ponto flutuante.
 */
function inicioDoDia(data: Date): number {
  return Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate())
}

function rotuloData(data: Date, hoje: Date): string {
  const dia = inicioDoDia(data)
  const hojeInicio = inicioDoDia(hoje)
  const ontemInicio = hojeInicio - 86_400_000

  if (dia === hojeInicio) return 'Hoje'
  if (dia === ontemInicio) return 'Ontem'

  const formatado = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(data)

  return data.getUTCFullYear() === hoje.getUTCFullYear()
    ? formatado
    : `${formatado} de ${data.getUTCFullYear()}`
}

export function groupByDate<T extends { data: Date }>(transacoes: T[], hoje: Date): GrupoPorData<T>[] {
  const grupos = new Map<number, { label: string; items: T[] }>()

  for (const t of transacoes) {
    const chave = inicioDoDia(t.data)
    const existente = grupos.get(chave)
    if (existente) {
      existente.items.push(t)
    } else {
      grupos.set(chave, { label: rotuloData(t.data, hoje), items: [t] })
    }
  }

  return [...grupos.entries()]
    .sort(([a], [b]) => b - a)
    .map(([, grupo]) => ({ dateLabel: grupo.label, items: grupo.items }))
}

export type FiltroConta =
  | { tipo: 'todas' }
  | { tipo: 'conta'; accountId: string }
  | { tipo: 'cartao'; creditCardId: string }

export interface Filtros {
  busca: string
  categoryId: string | null
  conta: FiltroConta
  tipoTransacao: TipoTransacao | null
}

export const FILTROS_VAZIOS: Filtros = {
  busca: '',
  categoryId: null,
  conta: { tipo: 'todas' },
  tipoTransacao: null,
}

export function filterTransactions<T extends TransacaoFiltravel>(
  transacoes: T[],
  filtros: Filtros,
): T[] {
  const busca = filtros.busca.trim().toLowerCase()

  return transacoes.filter((t) => {
    if (busca && !t.descricao.toLowerCase().includes(busca)) return false
    if (filtros.categoryId && t.categoryId !== filtros.categoryId) return false
    if (filtros.tipoTransacao && t.tipo !== filtros.tipoTransacao) return false
    if (filtros.conta.tipo === 'conta' && t.accountId !== filtros.conta.accountId) return false
    if (filtros.conta.tipo === 'cartao' && t.creditCardId !== filtros.conta.creditCardId) return false
    return true
  })
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- transactions`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/transactions.ts lib/finance/transactions.test.ts
git commit -m "feat: adiciona regras puras de totais, agrupamento e filtro de transações"
```

---

## Task 3: Seed de dados de teste

Sem UI de criar conta/categoria ainda (Sub-projeto 1 não inclui isso — ver spec, seção 2), um usuário recém-cadastrado chega às telas de Contas/Transações sem nada pra ver. Este script popula dados pra um usuário que já existe (criado via cadastro + onboarding normais).

**Files:**
- Create: `prisma/seed.ts`
- Modify: `prisma.config.ts` (campo `migrations.seed`), `package.json` (script `db:seed` + devDependency `tsx`)

**Interfaces:**
- Consumes: `prisma` de `lib/db/client.ts`
- Produces: nada consumido por código do app — é ferramenta de desenvolvimento, roda manualmente

- [ ] **Step 1: Instalar `tsx`**

```bash
npm install -D tsx
```

- [ ] **Step 2: Criar `prisma/seed.ts`**

```ts
import { prisma } from '../lib/db/client'

async function main() {
  const email = process.argv[2]
  if (!email) {
    throw new Error('Uso: npx prisma db seed -- <email-do-usuario-ja-cadastrado>')
  }

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) {
    throw new Error(
      `Nenhum usuário encontrado com o e-mail ${email}. Cadastre-se e complete o onboarding no app antes de rodar o seed.`,
    )
  }

  const contaCorrente = await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      instituicao: 'Nubank',
      saldoAtual: 350_000,
    },
  })
  await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Poupança',
      tipo: 'POUPANCA',
      moeda: 'BRL',
      instituicao: 'Nubank',
      saldoAtual: 1_200_000,
    },
  })
  const cartao = await prisma.creditCard.create({
    data: {
      userId: user.id,
      accountId: contaCorrente.id,
      nome: 'Cartão Nubank',
      limite: 500_000,
      diaFechamento: 20,
      diaVencimento: 27,
    },
  })

  const categoriasSeed = [
    { nome: 'Salário', icone: '💰', cor: 'oklch(60% 0.13 155)', tipo: 'RECEITA' as const },
    { nome: 'Freelance', icone: '💻', cor: 'oklch(56% 0.16 275)', tipo: 'RECEITA' as const },
    { nome: 'Alimentação', icone: '🍽️', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' as const },
    { nome: 'Transporte', icone: '🚗', cor: 'oklch(50% 0.13 70)', tipo: 'DESPESA' as const },
    { nome: 'Moradia', icone: '🏠', cor: 'oklch(56% 0.16 275)', tipo: 'DESPESA' as const },
    { nome: 'Lazer', icone: '🎮', cor: 'oklch(60% 0.13 155)', tipo: 'DESPESA' as const },
    { nome: 'Saúde', icone: '🏥', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' as const },
    { nome: 'Assinaturas', icone: '📱', cor: 'oklch(50% 0.13 70)', tipo: 'DESPESA' as const },
  ]

  const categorias = await Promise.all(
    categoriasSeed.map((c) => prisma.category.create({ data: { userId: user.id, ...c } })),
  )

  const salario = categorias.find((c) => c.nome === 'Salário')!
  const alimentacao = categorias.find((c) => c.nome === 'Alimentação')!
  const transporte = categorias.find((c) => c.nome === 'Transporte')!

  const hoje = new Date()
  const ontem = new Date(hoje.getTime() - 86_400_000)

  await prisma.transaction.createMany({
    data: [
      {
        userId: user.id,
        descricao: 'Salário',
        valor: 500_000,
        data: hoje,
        tipo: 'RECEITA',
        categoryId: salario.id,
        accountId: contaCorrente.id,
      },
      {
        userId: user.id,
        descricao: 'Supermercado',
        valor: 34_500,
        data: hoje,
        tipo: 'DESPESA',
        categoryId: alimentacao.id,
        creditCardId: cartao.id,
      },
      {
        userId: user.id,
        descricao: 'Uber',
        valor: 2_200,
        data: ontem,
        tipo: 'DESPESA',
        categoryId: transporte.id,
        accountId: contaCorrente.id,
      },
    ],
  })

  console.log(
    `Seed concluído para ${email}: 2 contas, 1 cartão, ${categorias.length} categorias, 3 transações.`,
  )
}

main()
  .catch((erro) => {
    console.error(erro)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
```

- [ ] **Step 3: Configurar o runner do seed em `prisma.config.ts`**

Este projeto já usa `prisma.config.ts` (Prisma 7) em vez do campo `"prisma"` do `package.json` — é lá que o comando de seed é declarado, dentro de `migrations`. Adicionar o campo `seed` ao objeto `migrations` já existente:

```ts
// This file was generated by Prisma, and assumes you have installed the following:
// npm install --save-dev prisma dotenv
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
```

E em `"scripts"` do `package.json`:

```json
"db:seed": "prisma db seed"
```

- [ ] **Step 4: Testar manualmente**

Pré-requisito: banco local rodando (`docker compose up -d`) e um usuário já cadastrado + onboarding concluído via `npm run dev` (crie um pelo `/login`, aba "Criar conta", se ainda não tiver um).

Run: `npx prisma db seed -- seu-email-de-teste@exemplo.com`
Expected: log "Seed concluído para ... : 2 contas, 1 cartão, 8 categorias, 3 transações." Conferir com `npm run db:studio` que os registros existem.

- [ ] **Step 5: Commit**

```bash
git add prisma/seed.ts prisma.config.ts package.json package-lock.json
git commit -m "chore: adiciona script de seed para contas, categorias e transações de teste"
```

---

## Task 4: Tela Contas (leitura)

**Files:**
- Modify: `app/(app)/contas/page.tsx`

**Interfaces:**
- Consumes: `auth` de `lib/auth`, `listAccounts` de `lib/db/accounts`, `listTransactions` de `lib/db/transactions`, `getProfile` de `lib/db/profile`, `computeTotals`/`isSameMonth` de `lib/finance/transactions`, `formatMoney` de `lib/finance/money`, `Card`/`CardEyebrow` de `components/ui/Card`
- Produces: nada consumido por outras tasks

- [ ] **Step 1: Reescrever `app/(app)/contas/page.tsx`**

```tsx
import { auth } from '@/lib/auth'
import { listAccounts } from '@/lib/db/accounts'
import { listTransactions } from '@/lib/db/transactions'
import { getProfile } from '@/lib/db/profile'
import { formatMoney } from '@/lib/finance/money'
import { computeTotals, isSameMonth } from '@/lib/finance/transactions'
import { Card, CardEyebrow } from '@/components/ui/Card'

export default async function ContasPage() {
  const userId = (await auth())!.user!.id!

  const [contas, transacoes, perfil] = await Promise.all([
    listAccounts(userId),
    listTransactions(userId),
    getProfile(userId),
  ])

  const moedaBase = perfil!.moedaBase
  // "Hoje" normalizado à meia-noite UTC, consistente com como as datas de
  // transação são gravadas — ver comentário em lib/finance/transactions.ts.
  const hoje = new Date(new Date().toISOString().slice(0, 10))
  const totaisDoMes = computeTotals(transacoes.filter((t) => isSameMonth(t.data, hoje)))
  const saldoConsolidado = contas.reduce((soma, conta) => soma + conta.saldoAtual, 0)

  return (
    <div className="flex flex-col gap-7">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">Contas</h1>
          <p className="mt-0.5 text-sm text-ink-soft">
            Visão consolidada de onde seu dinheiro está
          </p>
        </div>
        <button
          type="button"
          disabled
          title="Em breve"
          className="cursor-not-allowed rounded-control border border-line px-4.5 py-2.5 text-[13.5px] font-semibold text-ink-faint opacity-50"
        >
          + Conectar conta
        </button>
      </header>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Resumo financeiro</CardEyebrow>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4.5">
          <Card>
            <div className="mb-2 text-[12.5px] font-medium text-ink-soft">Saldo consolidado</div>
            <div className="text-[22px] font-bold tracking-[-0.01em] tabular-nums text-ink-strong">
              {formatMoney(saldoConsolidado, moedaBase)}
            </div>
          </Card>
          <Card>
            <div className="mb-2 text-[12.5px] font-medium text-ink-soft">Entradas do mês</div>
            <div className="text-[22px] font-bold tracking-[-0.01em] tabular-nums text-ink-strong">
              {formatMoney(totaisDoMes.totalIn, moedaBase)}
            </div>
          </Card>
          <Card>
            <div className="mb-2 text-[12.5px] font-medium text-ink-soft">Saídas do mês</div>
            <div className="text-[22px] font-bold tracking-[-0.01em] tabular-nums text-ink-strong">
              {formatMoney(totaisDoMes.totalOut, moedaBase)}
            </div>
          </Card>
          <Card>
            <div className="mb-2 text-[12.5px] font-medium text-ink-soft">Contas ativas</div>
            <div className="text-[22px] font-bold tracking-[-0.01em] text-ink-strong">
              {contas.length}
            </div>
          </Card>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Suas contas</CardEyebrow>
        <Card className="p-6">
          {contas.length === 0 ? (
            <p className="text-sm text-ink-soft">Nenhuma conta cadastrada ainda.</p>
          ) : (
            <div className="flex flex-col">
              {contas.map((conta) => (
                <div
                  key={conta.id}
                  className="flex items-center gap-3.5 border-b border-line py-3 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-ink">{conta.nome}</div>
                    <div className="mt-0.5 text-[11.5px] text-ink-soft">
                      {conta.tipo} · {conta.instituicao ?? 'Sem instituição'}
                    </div>
                  </div>
                  <div className="text-[15px] font-bold tabular-nums text-ink-strong">
                    {formatMoney(conta.saldoAtual, conta.moeda)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>
    </div>
  )
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 3: Ver no navegador**

Pré-requisito: ter rodado o seed da Task 3 para o usuário logado.

Run: `npm run dev`, logar, abrir `/contas`.
Expected: cards de resumo com valores do seed, lista com as 2 contas, botão "+ Conectar conta" desabilitado com tooltip "Em breve".

- [ ] **Step 4: Commit**

```bash
git add "app/(app)/contas/page.tsx"
git commit -m "feat: implementa a tela de Contas com resumo e lista"
```

---

## Task 5: Server Actions de transações

**Files:**
- Create: `app/(app)/transacoes/actions.ts`
- Test: `app/(app)/transacoes/actions.test.ts`

**Interfaces:**
- Consumes: `auth` de `lib/auth`, `createTransaction`/`recategorize` de `lib/db/transactions`, `parseMoney` de `lib/finance/money`
- Produces:
  - `type Resultado = { ok: true } | { ok: false; error: string }`
  - `type DadosNovaTransacao` (inferido do schema zod)
  - `criarTransacao(dados: DadosNovaTransacao): Promise<Resultado>`
  - `recategorizarTransacao(transactionId: string, categoryId: string): Promise<Resultado>`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/transacoes/actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/transactions', () => ({
  createTransaction: vi.fn(),
  recategorize: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createTransaction, recategorize } from '@/lib/db/transactions'
import { auth } from '@/lib/auth'
import { criarTransacao, recategorizarTransacao } from './actions'

const dadosValidos = {
  descricao: 'Supermercado',
  valor: '150,00',
  data: '2026-07-25',
  tipo: 'DESPESA' as const,
  categoryId: 'cat-1',
  accountId: 'acc-1',
  creditCardId: null,
  moeda: 'BRL' as const,
}

describe('criarTransacao', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const resultado = await criarTransacao(dadosValidos)
    expect(resultado).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(createTransaction).not.toHaveBeenCalled()
  })

  it('recusa descrição vazia', async () => {
    const resultado = await criarTransacao({ ...dadosValidos, descricao: '  ' })
    expect(resultado.ok).toBe(false)
  })

  it('recusa quando não há conta nem cartão', async () => {
    const resultado = await criarTransacao({
      ...dadosValidos,
      accountId: null,
      creditCardId: null,
    })
    expect(resultado).toEqual({ ok: false, error: 'Escolha uma conta ou um cartão.' })
  })

  it('recusa quando conta e cartão são informados juntos', async () => {
    const resultado = await criarTransacao({
      ...dadosValidos,
      accountId: 'acc-1',
      creditCardId: 'card-1',
    })
    expect(resultado).toEqual({
      ok: false,
      error: 'Escolha só uma conta ou um cartão, não os dois.',
    })
  })

  it('converte o valor pra centavos', async () => {
    await criarTransacao(dadosValidos)

    const args = vi.mocked(createTransaction).mock.calls[0][0]
    expect(args.valor).toBe(15000)
  })

  it('força categoria nula quando o tipo é receita', async () => {
    await criarTransacao({ ...dadosValidos, tipo: 'RECEITA', categoryId: 'cat-1' })

    const args = vi.mocked(createTransaction).mock.calls[0][0]
    expect(args.categoryId).toBeNull()
  })

  it('grava userId da sessão, não um valor arbitrário', async () => {
    await criarTransacao(dadosValidos)

    const args = vi.mocked(createTransaction).mock.calls[0][0]
    expect(args.userId).toBe('u1')
  })

  it('repassa o erro quando createTransaction rejeita categoria/conta/cartão que não pertencem ao usuário', async () => {
    vi.mocked(createTransaction).mockRejectedValue(new Error('Categoria não encontrada.'))

    const resultado = await criarTransacao(dadosValidos)
    expect(resultado).toEqual({ ok: false, error: 'Categoria não encontrada.' })
  })
})

describe('recategorizarTransacao', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const resultado = await recategorizarTransacao('tx-1', 'cat-1')
    expect(resultado).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(recategorize).not.toHaveBeenCalled()
  })

  it('retorna erro quando a transação não é encontrada ou a categoria não pertence ao usuário', async () => {
    vi.mocked(recategorize).mockResolvedValue(false)

    const resultado = await recategorizarTransacao('tx-inexistente', 'cat-1')
    expect(resultado).toEqual({ ok: false, error: 'Não foi possível recategorizar.' })
  })

  it('recategoriza com sucesso', async () => {
    vi.mocked(recategorize).mockResolvedValue(true)

    const resultado = await recategorizarTransacao('tx-1', 'cat-1')
    expect(resultado).toEqual({ ok: true })
    expect(recategorize).toHaveBeenCalledWith('tx-1', 'u1', 'cat-1')
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- transacoes/actions`
Expected: FAIL — "Failed to resolve import './actions'"

- [ ] **Step 3: Implementar `app/(app)/transacoes/actions.ts`**

```ts
'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { createTransaction, recategorize } from '@/lib/db/transactions'
import { parseMoney } from '@/lib/finance/money'

export type Resultado = { ok: true } | { ok: false; error: string }

const schemaNovaTransacao = z.object({
  descricao: z.string().trim().min(1, { message: 'Informe uma descrição.' }),
  valor: z.string().min(1, { message: 'Informe um valor.' }),
  data: z.string().min(1, { message: 'Informe uma data.' }),
  tipo: z.enum(['RECEITA', 'DESPESA']),
  categoryId: z.string().nullable(),
  accountId: z.string().nullable(),
  creditCardId: z.string().nullable(),
  moeda: z.enum(['BRL', 'USD', 'EUR', 'GBP']),
})

export type DadosNovaTransacao = z.infer<typeof schemaNovaTransacao>

export async function criarTransacao(dados: DadosNovaTransacao): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) {
    return { ok: false, error: 'Sessão expirada.' }
  }

  const parsed = schemaNovaTransacao.safeParse(dados)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message }
  }
  const d = parsed.data

  if (!d.accountId && !d.creditCardId) {
    return { ok: false, error: 'Escolha uma conta ou um cartão.' }
  }
  if (d.accountId && d.creditCardId) {
    return { ok: false, error: 'Escolha só uma conta ou um cartão, não os dois.' }
  }

  const valor = parseMoney(d.valor, d.moeda)
  if (valor === null || valor <= 0) {
    return { ok: false, error: 'Valor inválido.' }
  }

  try {
    await createTransaction({
      userId: sessao.user.id,
      descricao: d.descricao.trim(),
      valor,
      data: new Date(d.data),
      tipo: d.tipo,
      categoryId: d.tipo === 'DESPESA' ? d.categoryId : null,
      accountId: d.accountId,
      creditCardId: d.creditCardId,
    })
  } catch (erro) {
    // createTransaction lança quando categoryId/accountId/creditCardId não
    // pertencem ao usuário — só alcançável chamando a Action fora da UI,
    // já que a UI só oferece as próprias contas/categorias do usuário.
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível criar a transação.'
    return { ok: false, error: mensagem }
  }

  revalidatePath('/transacoes')
  return { ok: true }
}

export async function recategorizarTransacao(
  transactionId: string,
  categoryId: string,
): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) {
    return { ok: false, error: 'Sessão expirada.' }
  }

  const atualizou = await recategorize(transactionId, sessao.user.id, categoryId)
  if (!atualizou) {
    // Cobre tanto "transação não é sua" quanto "categoria não é sua" — as
    // duas colapsam no mesmo `false` de `recategorize`, e do ponto de vista
    // do usuário legítimo (que só vê suas próprias transações e categorias
    // na UI) o resultado prático é o mesmo: a ação não é permitida.
    return { ok: false, error: 'Não foi possível recategorizar.' }
  }

  revalidatePath('/transacoes')
  return { ok: true }
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- transacoes/actions`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/transacoes/actions.ts" "app/(app)/transacoes/actions.test.ts"
git commit -m "feat: adiciona Server Actions de criar e recategorizar transação"
```

---

## Task 6: Tela Transações — filtros, busca, lista e recategorização

**Files:**
- Create: `app/(app)/transacoes/TransacoesView.tsx`
- Test: `app/(app)/transacoes/TransacoesView.test.tsx`
- Modify: `app/(app)/transacoes/page.tsx`

**Interfaces:**
- Consumes: `TransacaoComRelacoes` de `lib/db/transactions`, `ContaComCartoes` de `lib/db/accounts`, `Category` de `@prisma/client`, `FILTROS_VAZIOS`/`filterTransactions`/`groupByDate`/`computeTotals`/`type Filtros` de `lib/finance/transactions`, `formatMoney` de `lib/finance/money`, `cn` de `lib/utils/cn`, `recategorizarTransacao` de `./actions`
- Produces: `<TransacoesView transacoesIniciais categorias contas moedaBase />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/transacoes/TransacoesView.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { Category } from '@prisma/client'
import type { TransacaoComRelacoes } from '@/lib/db/transactions'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { TransacoesView } from './TransacoesView'
import { recategorizarTransacao } from './actions'

vi.mock('./actions', () => ({
  recategorizarTransacao: vi.fn().mockResolvedValue({ ok: true }),
  criarTransacao: vi.fn().mockResolvedValue({ ok: true }),
}))

function categoria(overrides: Partial<Category> = {}): Category {
  return {
    id: 'cat-1',
    userId: 'u1',
    nome: 'Alimentação',
    icone: '🍽️',
    cor: 'oklch(58% 0.16 25)',
    tipo: 'DESPESA',
    parentId: null,
    ...overrides,
  }
}

function conta(overrides: Partial<ContaComCartoes> = {}): ContaComCartoes {
  return {
    id: 'acc-1',
    userId: 'u1',
    nome: 'Conta corrente',
    instituicao: 'Nubank',
    tipo: 'CORRENTE',
    moeda: 'BRL',
    saldoAtual: 100_000,
    arquivada: false,
    criadoEm: new Date('2026-01-01'),
    creditCards: [],
    ...overrides,
  }
}

function transacao(overrides: Partial<TransacaoComRelacoes> = {}): TransacaoComRelacoes {
  const cat = overrides.category ?? categoria()
  return {
    id: overrides.id ?? 'tx-1',
    userId: 'u1',
    data: new Date('2026-07-25'),
    valor: 1000,
    descricao: 'Mercado',
    tipo: 'DESPESA',
    status: 'CONFIRMADA',
    origem: 'MANUAL',
    accountId: 'acc-1',
    creditCardId: null,
    categoryId: cat.id,
    installmentId: null,
    importId: null,
    transferId: null,
    criadoEm: new Date('2026-07-25'),
    category: cat,
    account: conta(),
    creditCard: null,
    ...overrides,
  }
}

describe('TransacoesView', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lista as transações', () => {
    render(
      <TransacoesView
        transacoesIniciais={[transacao()]}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )
    expect(screen.getByText('Mercado')).toBeInTheDocument()
  })

  it('filtra pela busca em tempo real', () => {
    render(
      <TransacoesView
        transacoesIniciais={[
          transacao({ id: 'a', descricao: 'Mercado Extra' }),
          transacao({ id: 'b', descricao: 'Uber' }),
        ]}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Buscar por descrição...'), {
      target: { value: 'uber' },
    })

    expect(screen.queryByText('Mercado Extra')).not.toBeInTheDocument()
    expect(screen.getByText('Uber')).toBeInTheDocument()
  })

  it('filtra por chip de categoria', () => {
    const alimentacao = categoria({ id: 'cat-alimentacao', nome: 'Alimentação' })
    const transporte = categoria({ id: 'cat-transporte', nome: 'Transporte' })
    render(
      <TransacoesView
        transacoesIniciais={[
          transacao({
            id: 'a',
            descricao: 'Mercado',
            category: alimentacao,
            categoryId: alimentacao.id,
          }),
          transacao({
            id: 'b',
            descricao: 'Uber',
            category: transporte,
            categoryId: transporte.id,
          }),
        ]}
        categorias={[alimentacao, transporte]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Transporte' }))

    expect(screen.queryByText('Mercado')).not.toBeInTheDocument()
    expect(screen.getByText('Uber')).toBeInTheDocument()
  })

  it('mostra estado vazio e permite limpar filtros', () => {
    render(
      <TransacoesView
        transacoesIniciais={[transacao({ descricao: 'Mercado' })]}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Buscar por descrição...'), {
      target: { value: 'nada-corresponde' },
    })
    expect(
      screen.getByText('Nenhuma transação encontrada com esses filtros.'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(screen.getByText('Mercado')).toBeInTheDocument()
  })

  it('permite recategorizar uma transação pelo dropdown da linha', () => {
    const alimentacao = categoria({ id: 'cat-alimentacao', nome: 'Alimentação' })
    const transporte = categoria({ id: 'cat-transporte', nome: 'Transporte' })
    render(
      <TransacoesView
        transacoesIniciais={[
          transacao({ descricao: 'Uber', category: transporte, categoryId: transporte.id }),
        ]}
        categorias={[alimentacao, transporte]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Editar categoria de Uber' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Categorizar Uber como Alimentação' }),
    )

    expect(recategorizarTransacao).toHaveBeenCalledWith('tx-1', 'cat-alimentacao')
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- TransacoesView`
Expected: FAIL — "Failed to resolve import './TransacoesView'"

- [ ] **Step 3: Implementar `app/(app)/transacoes/TransacoesView.tsx`**

```tsx
'use client'

import { useMemo, useState, useTransition } from 'react'
import { cn } from '@/lib/utils/cn'
import { formatMoney } from '@/lib/finance/money'
import {
  FILTROS_VAZIOS,
  filterTransactions,
  groupByDate,
  computeTotals,
  type Filtros,
} from '@/lib/finance/transactions'
import type { TransacaoComRelacoes } from '@/lib/db/transactions'
import type { ContaComCartoes } from '@/lib/db/accounts'
import type { Category, Currency } from '@prisma/client'
import { recategorizarTransacao } from './actions'
import { NovaTransacaoModal } from './NovaTransacaoModal'

interface TransacoesViewProps {
  transacoesIniciais: TransacaoComRelacoes[]
  categorias: Category[]
  contas: ContaComCartoes[]
  moedaBase: Currency
}

const CHIP_BASE =
  'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] cursor-pointer transition-colors'
const CHIP_INATIVO = 'bg-field text-ink-soft hover:bg-tab-idle'
const CHIP_ATIVO = 'bg-accent-soft text-accent font-semibold'

export function TransacoesView({
  transacoesIniciais,
  categorias,
  contas,
  moedaBase,
}: TransacoesViewProps) {
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS)
  const [modalAberto, setModalAberto] = useState(false)
  const [categorizando, setCategorizando] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const filtradas = useMemo(
    () => filterTransactions(transacoesIniciais, filtros),
    [transacoesIniciais, filtros],
  )
  // "Hoje" normalizado à meia-noite UTC — ver comentário em lib/finance/transactions.ts.
  const grupos = useMemo(
    () => groupByDate(filtradas, new Date(new Date().toISOString().slice(0, 10))),
    [filtradas],
  )
  const totais = computeTotals(filtradas)

  function limparFiltros() {
    setFiltros(FILTROS_VAZIOS)
  }

  function recategorizar(transactionId: string, categoryId: string) {
    setCategorizando(null)
    startTransition(() => {
      recategorizarTransacao(transactionId, categoryId)
    })
  }

  return (
    <div className="flex flex-col gap-7">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">Transações</h1>
          <p className="mt-0.5 text-sm text-ink-soft">
            Busque, filtre e categorize seus lançamentos
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalAberto(true)}
          className="cursor-pointer rounded-control border border-line bg-surface px-4.5 py-2.5 text-[13.5px] font-semibold text-ink"
        >
          + Nova transação
        </button>
      </header>

      <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5.5 shadow-card">
        <input
          type="text"
          value={filtros.busca}
          onChange={(e) => setFiltros((f) => ({ ...f, busca: e.target.value }))}
          placeholder="Buscar por descrição..."
          className="w-full rounded-control border border-field-line bg-field px-3.5 py-2.5 text-[13.5px] text-ink outline-none focus:border-accent"
        />

        <div className="flex flex-col gap-2">
          <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
            Categoria
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setFiltros((f) => ({ ...f, categoryId: null }))}
              className={cn(CHIP_BASE, filtros.categoryId === null ? CHIP_ATIVO : CHIP_INATIVO)}
            >
              Todas
            </button>
            {categorias.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFiltros((f) => ({ ...f, categoryId: cat.id }))}
                className={cn(CHIP_BASE, filtros.categoryId === cat.id ? CHIP_ATIVO : CHIP_INATIVO)}
              >
                <span className="h-1.75 w-1.75 rounded-full" style={{ background: cat.cor }} />
                {cat.nome}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-7">
          <div className="flex flex-col gap-2">
            <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
              Conta
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFiltros((f) => ({ ...f, conta: { tipo: 'todas' } }))}
                className={cn(CHIP_BASE, filtros.conta.tipo === 'todas' ? CHIP_ATIVO : CHIP_INATIVO)}
              >
                Todas
              </button>
              {contas.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() =>
                    setFiltros((f) => ({ ...f, conta: { tipo: 'conta', accountId: c.id } }))
                  }
                  className={cn(
                    CHIP_BASE,
                    filtros.conta.tipo === 'conta' && filtros.conta.accountId === c.id
                      ? CHIP_ATIVO
                      : CHIP_INATIVO,
                  )}
                >
                  {c.nome}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
              Tipo
            </div>
            <div className="flex gap-2">
              {(
                [
                  { valor: null, rotulo: 'Todas' },
                  { valor: 'RECEITA', rotulo: 'Receita' },
                  { valor: 'DESPESA', rotulo: 'Despesa' },
                ] as const
              ).map((opcao) => (
                <button
                  key={opcao.rotulo}
                  type="button"
                  onClick={() => setFiltros((f) => ({ ...f, tipoTransacao: opcao.valor }))}
                  className={cn(
                    CHIP_BASE,
                    filtros.tipoTransacao === opcao.valor ? CHIP_ATIVO : CHIP_INATIVO,
                  )}
                >
                  {opcao.rotulo}
                </button>
              ))}
            </div>
          </div>
        </div>

        {(() => {
          const filtroConta = filtros.conta
          if (filtroConta.tipo !== 'conta') return null
          const contaAtiva = contas.find((c) => c.id === filtroConta.accountId)
          if (!contaAtiva || contaAtiva.creditCards.length === 0) return null

          return (
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                Cartões desta conta
              </div>
              <div className="flex flex-wrap gap-2">
                {contaAtiva.creditCards.map((cartao) => (
                  <button
                    key={cartao.id}
                    type="button"
                    onClick={() =>
                      setFiltros((f) => ({
                        ...f,
                        conta: { tipo: 'cartao', creditCardId: cartao.id },
                      }))
                    }
                    className={cn(
                      CHIP_BASE,
                      filtros.conta.tipo === 'cartao' && filtros.conta.creditCardId === cartao.id
                        ? CHIP_ATIVO
                        : CHIP_INATIVO,
                    )}
                  >
                    {cartao.nome}
                  </button>
                ))}
              </div>
            </div>
          )
        })()}
      </section>

      <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="text-[14.5px] font-semibold text-ink">Todos os lançamentos</div>
          <div className="text-[12.5px] text-ink-soft">
            {filtradas.length} lançamento{filtradas.length === 1 ? '' : 's'} · Entradas{' '}
            {formatMoney(totais.totalIn, moedaBase)} · Saídas {formatMoney(totais.totalOut, moedaBase)} ·
            Saldo{' '}
            <span
              className={cn('font-semibold', totais.net >= 0 ? 'text-success' : 'text-danger')}
            >
              {formatMoney(totais.net, moedaBase)}
            </span>
          </div>
        </div>

        {grupos.length === 0 ? (
          <div className="py-10 text-center">
            <p className="mb-3 text-sm text-ink-soft">
              Nenhuma transação encontrada com esses filtros.
            </p>
            <button
              type="button"
              onClick={limparFiltros}
              className="cursor-pointer rounded-full bg-accent-soft px-3.5 py-1.5 text-[12.5px] font-semibold text-accent"
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <div className="max-h-140 overflow-y-auto">
            {grupos.map((grupo) => (
              <div key={grupo.dateLabel} className="mb-4.5">
                <div className="sticky top-0 bg-surface py-1 text-[11.5px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                  {grupo.dateLabel}
                </div>
                {grupo.items.map((tx) => (
                  <TransacaoRow
                    key={tx.id}
                    transacao={tx}
                    categorias={categorias}
                    moedaBase={moedaBase}
                    categorizando={categorizando === tx.id}
                    onAbrirCategorizar={() => setCategorizando(tx.id)}
                    onFecharCategorizar={() => setCategorizando(null)}
                    onEscolherCategoria={(categoryId) => recategorizar(tx.id, categoryId)}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      <NovaTransacaoModal
        aberto={modalAberto}
        onFechar={() => setModalAberto(false)}
        categorias={categorias}
        contas={contas}
        moedaBase={moedaBase}
      />
    </div>
  )
}

interface TransacaoRowProps {
  transacao: TransacaoComRelacoes
  categorias: Category[]
  moedaBase: Currency
  categorizando: boolean
  onAbrirCategorizar: () => void
  onFecharCategorizar: () => void
  onEscolherCategoria: (categoryId: string) => void
}

function TransacaoRow({
  transacao,
  categorias,
  moedaBase,
  categorizando,
  onAbrirCategorizar,
  onFecharCategorizar,
  onEscolherCategoria,
}: TransacaoRowProps) {
  const opcoesCategoria = categorias.filter((c) => c.tipo === transacao.tipo)
  const positivo = transacao.tipo === 'RECEITA'
  const rotuloLocal = transacao.account?.nome ?? transacao.creditCard?.nome ?? ''
  const moeda = transacao.account?.moeda ?? transacao.creditCard?.account.moeda ?? moedaBase

  return (
    <div
      data-testid="linha-transacao"
      className="relative flex items-center gap-2.75 border-b border-line py-2.5 last:border-b-0"
    >
      <div
        className="h-2 w-2 flex-shrink-0 rounded-full"
        style={{ background: transacao.category?.cor ?? 'var(--color-ink-faint)' }}
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-ink">{transacao.descricao}</div>
        <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-ink-soft">
          <button
            type="button"
            onClick={onAbrirCategorizar}
            aria-label={`Editar categoria de ${transacao.descricao}`}
            className="cursor-pointer hover:underline"
          >
            {transacao.category?.nome ?? 'Sem categoria'}
          </button>
          <span>· {rotuloLocal}</span>
        </div>
      </div>
      <div
        className={cn(
          'text-[13px] font-semibold tabular-nums',
          positivo ? 'text-success' : 'text-danger',
        )}
      >
        {positivo ? '+' : '-'} {formatMoney(transacao.valor, moeda)}
      </div>

      {categorizando && (
        <div className="absolute top-8 left-8 z-10 flex min-w-42.5 flex-col gap-0.5 rounded-control border border-line bg-surface p-1.5 shadow-card">
          {opcoesCategoria.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onEscolherCategoria(cat.id)}
              aria-label={`Categorizar ${transacao.descricao} como ${cat.nome}`}
              className="flex cursor-pointer items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-[12.5px] text-ink hover:bg-tab-idle"
            >
              <span className="h-1.75 w-1.75 rounded-full" style={{ background: cat.cor }} />
              {cat.nome}
            </button>
          ))}
          <button
            type="button"
            onClick={onFecharCategorizar}
            className="mt-1 cursor-pointer rounded-control px-2.5 py-1.5 text-left text-[11.5px] text-ink-faint hover:bg-tab-idle"
          >
            Cancelar
          </button>
        </div>
      )}
    </div>
  )
}
```

Este passo importa `NovaTransacaoModal` de `./NovaTransacaoModal`, que só é criado na Task 7. Para rodar o teste desta task isoladamente, crie temporariamente um arquivo `NovaTransacaoModal.tsx` vazio:

```tsx
export function NovaTransacaoModal() {
  return null
}
```

A Task 7 substitui esse arquivo pela implementação completa.

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- TransacoesView`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Atualizar `app/(app)/transacoes/page.tsx`**

```tsx
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { listTransactions } from '@/lib/db/transactions'
import { listCategories } from '@/lib/db/categories'
import { listAccounts } from '@/lib/db/accounts'
import { TransacoesView } from './TransacoesView'

export default async function TransacoesPage() {
  const userId = (await auth())!.user!.id!

  const [transacoes, categorias, contas, perfil] = await Promise.all([
    listTransactions(userId),
    listCategories(userId),
    listAccounts(userId),
    getProfile(userId),
  ])

  return (
    <TransacoesView
      transacoesIniciais={transacoes}
      categorias={categorias}
      contas={contas}
      moedaBase={perfil!.moedaBase}
    />
  )
}
```

- [ ] **Step 6: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)/transacoes/TransacoesView.tsx" "app/(app)/transacoes/TransacoesView.test.tsx" "app/(app)/transacoes/page.tsx" "app/(app)/transacoes/NovaTransacaoModal.tsx"
git commit -m "feat: implementa filtros, busca, lista e recategorização de transações"
```

---

## Task 7: Modal "Nova transação"

**Files:**
- Create (substitui o stub da Task 6): `app/(app)/transacoes/NovaTransacaoModal.tsx`
- Test: `app/(app)/transacoes/NovaTransacaoModal.test.tsx`

**Interfaces:**
- Consumes: `criarTransacao` de `./actions`, `ContaComCartoes` de `lib/db/accounts`, `Category`/`Currency` de `@prisma/client`, `cn` de `lib/utils/cn`
- Produces: `<NovaTransacaoModal aberto onFechar categorias contas moedaBase />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/transacoes/NovaTransacaoModal.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { Category } from '@prisma/client'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { NovaTransacaoModal } from './NovaTransacaoModal'
import { criarTransacao } from './actions'

vi.mock('./actions', () => ({
  criarTransacao: vi.fn(),
}))

function categoria(overrides: Partial<Category> = {}): Category {
  return {
    id: 'cat-1',
    userId: 'u1',
    nome: 'Alimentação',
    icone: '🍽️',
    cor: 'oklch(58% 0.16 25)',
    tipo: 'DESPESA',
    parentId: null,
    ...overrides,
  }
}

function conta(overrides: Partial<ContaComCartoes> = {}): ContaComCartoes {
  return {
    id: 'acc-1',
    userId: 'u1',
    nome: 'Conta corrente',
    instituicao: 'Nubank',
    tipo: 'CORRENTE',
    moeda: 'BRL',
    saldoAtual: 100_000,
    arquivada: false,
    criadoEm: new Date('2026-01-01'),
    creditCards: [],
    ...overrides,
  }
}

describe('NovaTransacaoModal', () => {
  beforeEach(() => vi.clearAllMocks())

  it('não renderiza nada quando fechado', () => {
    const { container } = render(
      <NovaTransacaoModal
        aberto={false}
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('mostra chips de categoria só para despesa', () => {
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )
    expect(screen.getByText('Alimentação')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Receita' }))
    expect(screen.queryByText('Alimentação')).not.toBeInTheDocument()
  })

  it('mostra sub-chips de cartão quando a conta selecionada tem cartão', () => {
    const contaComCartao = conta({
      creditCards: [
        {
          id: 'card-1',
          userId: 'u1',
          accountId: 'acc-1',
          nome: 'Cartão Nubank',
          bandeira: null,
          limite: 500_000,
          diaFechamento: 20,
          diaVencimento: 27,
          arquivado: false,
          criadoEm: new Date('2026-01-01'),
        },
      ],
    })
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[contaComCartao]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    expect(screen.getByRole('button', { name: 'Cartão Nubank' })).toBeInTheDocument()
  })

  it('acusa erro quando nenhuma conta ou cartão é escolhido', () => {
    render(
      <NovaTransacaoModal
        aberto
        onFechar={vi.fn()}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    expect(screen.getByText('Escolha uma conta ou um cartão.')).toBeInTheDocument()
    expect(criarTransacao).not.toHaveBeenCalled()
  })

  it('envia os dados corretos ao confirmar', async () => {
    vi.mocked(criarTransacao).mockResolvedValue({ ok: true })
    const onFechar = vi.fn()

    render(
      <NovaTransacaoModal
        aberto
        onFechar={onFechar}
        categorias={[categoria()]}
        contas={[conta()]}
        moedaBase="BRL"
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Ex: Mercado, Uber, Freela'), {
      target: { value: 'Supermercado' },
    })
    fireEvent.change(screen.getByPlaceholderText('0,00'), { target: { value: '150,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Alimentação' }))
    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() => expect(onFechar).toHaveBeenCalled())

    expect(criarTransacao).toHaveBeenCalledWith(
      expect.objectContaining({
        descricao: 'Supermercado',
        valor: '150,00',
        tipo: 'DESPESA',
        categoryId: 'cat-1',
        accountId: 'acc-1',
        creditCardId: null,
        moeda: 'BRL',
      }),
    )
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- NovaTransacaoModal`
Expected: FAIL — o stub da Task 6 não recebe as props nem renderiza os campos.

- [ ] **Step 3: Implementar `app/(app)/transacoes/NovaTransacaoModal.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { cn } from '@/lib/utils/cn'
import type { Category, Currency } from '@prisma/client'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { criarTransacao } from './actions'

interface NovaTransacaoModalProps {
  aberto: boolean
  onFechar: () => void
  categorias: Category[]
  contas: ContaComCartoes[]
  moedaBase: Currency
}

type Destino = { tipo: 'conta'; accountId: string } | { tipo: 'cartao'; creditCardId: string }

const CHIP_BASE = 'rounded-full px-3 py-1.5 text-[12.5px] cursor-pointer transition-colors'
const CHIP_ATIVO = 'bg-accent-soft font-semibold text-accent'
const CHIP_INATIVO = 'bg-field text-ink-soft'

function hoje(): string {
  return new Date().toISOString().slice(0, 10)
}

export function NovaTransacaoModal({
  aberto,
  onFechar,
  categorias,
  contas,
  moedaBase,
}: NovaTransacaoModalProps) {
  const [tipo, setTipo] = useState<'RECEITA' | 'DESPESA'>('DESPESA')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState('')
  const [data, setData] = useState(hoje())
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [destino, setDestino] = useState<Destino | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (!aberto) return null

  const categoriasDoTipo = categorias.filter((c) => c.tipo === tipo)
  const contaSelecionada =
    destino?.tipo === 'conta' ? contas.find((c) => c.id === destino.accountId) : undefined

  function limpar() {
    setTipo('DESPESA')
    setDescricao('')
    setValor('')
    setData(hoje())
    setCategoryId(null)
    setDestino(null)
    setErro(null)
  }

  function fechar() {
    limpar()
    onFechar()
  }

  function confirmar() {
    if (!destino) {
      setErro('Escolha uma conta ou um cartão.')
      return
    }

    startTransition(async () => {
      const resultado = await criarTransacao({
        descricao,
        valor,
        data,
        tipo,
        categoryId: tipo === 'DESPESA' ? categoryId : null,
        accountId: destino.tipo === 'conta' ? destino.accountId : null,
        creditCardId: destino.tipo === 'cartao' ? destino.creditCardId : null,
        moeda: moedaBase,
      })

      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }

      fechar()
    })
  }

  return (
    <div onClick={fechar} className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-5">
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Nova transação"
        className="flex w-full max-w-105 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
      >
        <div className="text-base font-bold text-ink-strong">Nova transação</div>

        <div className="flex gap-2">
          {(['DESPESA', 'RECEITA'] as const).map((opcao) => (
            <button
              key={opcao}
              type="button"
              onClick={() => setTipo(opcao)}
              className={cn(
                'flex-1 rounded-control py-2 text-center text-[13px] cursor-pointer transition-colors',
                tipo === opcao ? CHIP_ATIVO : CHIP_INATIVO,
              )}
            >
              {opcao === 'DESPESA' ? 'Despesa' : 'Receita'}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
            Descrição
          </label>
          <input
            type="text"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex: Mercado, Uber, Freela"
            className="rounded-control border border-field-line bg-field px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-accent"
          />
        </div>

        <div className="flex gap-3">
          <div className="flex flex-1 flex-col gap-1.5">
            <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
              Valor
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="0,00"
              className="rounded-control border border-field-line bg-field px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-accent"
            />
          </div>
          <div className="flex flex-1 flex-col gap-1.5">
            <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
              Data
            </label>
            <input
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              className="rounded-control border border-field-line bg-field px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-accent"
            />
          </div>
        </div>

        {tipo === 'DESPESA' && (
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
              Categoria
            </label>
            <div className="flex flex-wrap gap-2">
              {categoriasDoTipo.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className={cn(CHIP_BASE, categoryId === cat.id ? CHIP_ATIVO : CHIP_INATIVO)}
                >
                  {cat.nome}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
            Conta
          </label>
          <div className="flex flex-wrap gap-2">
            {contas.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setDestino({ tipo: 'conta', accountId: c.id })}
                className={cn(
                  CHIP_BASE,
                  destino?.tipo === 'conta' && destino.accountId === c.id ? CHIP_ATIVO : CHIP_INATIVO,
                )}
              >
                {c.nome}
              </button>
            ))}
          </div>

          {contaSelecionada && contaSelecionada.creditCards.length > 0 && (
            <div className="mt-1 flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                Cartões desta conta
              </label>
              <div className="flex flex-wrap gap-2">
                {contaSelecionada.creditCards.map((cartao) => (
                  <button
                    key={cartao.id}
                    type="button"
                    onClick={() => setDestino({ tipo: 'cartao', creditCardId: cartao.id })}
                    className={cn(
                      CHIP_BASE,
                      destino?.tipo === 'cartao' && destino.creditCardId === cartao.id
                        ? CHIP_ATIVO
                        : CHIP_INATIVO,
                    )}
                  >
                    {cartao.nome}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {erro && <div className="text-[12.5px] text-danger">{erro}</div>}

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={fechar}
            className="cursor-pointer rounded-control border border-line px-4 py-2 text-[13px] font-semibold text-ink"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={pending}
            className="cursor-pointer rounded-control bg-accent px-4 py-2 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? 'Adicionando...' : 'Adicionar'}
          </button>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- NovaTransacaoModal`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Rodar a suíte inteira de unitários**

Run: `npm run typecheck && npm test`
Expected: sem erros, tudo passando (inclui os testes da Task 6, que agora usam a implementação real do modal em vez do stub).

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/transacoes/NovaTransacaoModal.tsx" "app/(app)/transacoes/NovaTransacaoModal.test.tsx"
git commit -m "feat: implementa o modal de nova transação"
```

---

## Task 8: E2E do fluxo completo

**Files:**
- Create: `e2e/nucleo-financeiro.spec.ts`

**Interfaces:**
- Consumes: aplicação completa das tasks anteriores; `@prisma/client` + `@prisma/adapter-pg` direto (só neste arquivo de teste — não é código do app, é ferramenta de teste, mesma exceção que o seed da Task 3)
- Produces: nada consumido por outras tasks

Sem UI de criar conta/categoria, o teste precisa semear os dois direto no banco depois do cadastro+onboarding via UI — não há outro jeito de ter uma conta pra escolher no modal.

- [ ] **Step 1: Criar `e2e/nucleo-financeiro.spec.ts`**

```ts
import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// Mesma URL do banco de teste já usada em playwright.config.ts. O processo
// do test runner é separado do dev server que o Playwright sobe — importar
// lib/db/client aqui pegaria o DATABASE_URL do .env local, não o do banco
// de teste, então a conexão é montada direto, sem passar pelo singleton do
// app.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function emailUnico() {
  return `teste-financeiro-${Date.now()}@exemplo.com`
}

async function cadastrarEOnboardar(page: Page, email: string) {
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

async function semearContaECategoria(email: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } })

  const conta = await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      instituicao: 'Nubank',
      saldoAtual: 100_000,
    },
  })
  const alimentacao = await prisma.category.create({
    data: {
      userId: user.id,
      nome: 'Alimentação',
      icone: '🍽️',
      cor: 'oklch(58% 0.16 25)',
      tipo: 'DESPESA',
    },
  })

  return { userId: user.id, contaId: conta.id, categoriaId: alimentacao.id }
}

test('cria uma transação, ela aparece na lista e o filtro de busca funciona', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  await semearContaECategoria(email)

  await page.getByRole('link', { name: 'Transações' }).click()
  await expect(page).toHaveURL('/transacoes')

  await page.getByRole('button', { name: '+ Nova transação' }).click()
  const modal = page.getByRole('dialog', { name: 'Nova transação' })
  await modal.getByPlaceholder('Ex: Mercado, Uber, Freela').fill('Supermercado')
  await modal.getByPlaceholder('0,00').fill('150,00')
  await modal.getByRole('button', { name: 'Alimentação' }).click()
  await modal.getByRole('button', { name: 'Conta corrente' }).click()
  await modal.getByRole('button', { name: 'Adicionar' }).click()

  await expect(page.getByText('Supermercado')).toBeVisible()
  await expect(page.getByText('Hoje')).toBeVisible()

  await page.getByPlaceholder('Buscar por descrição...').fill('nada-corresponde')
  await expect(page.getByText('Nenhuma transação encontrada com esses filtros.')).toBeVisible()

  await page.getByRole('button', { name: 'Limpar filtros' }).click()
  await expect(page.getByText('Supermercado')).toBeVisible()
})

test('recategoriza uma transação existente pelo dropdown da linha', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  const { userId, contaId } = await semearContaECategoria(email)

  const transporte = await prisma.category.create({
    data: {
      userId,
      nome: 'Transporte',
      icone: '🚗',
      cor: 'oklch(50% 0.13 70)',
      tipo: 'DESPESA',
    },
  })
  await prisma.transaction.create({
    data: {
      userId,
      descricao: 'Uber',
      valor: 2_200,
      data: new Date(),
      tipo: 'DESPESA',
      accountId: contaId,
      categoryId: transporte.id,
    },
  })

  await page.goto('/transacoes')
  await expect(page.getByText('Uber')).toBeVisible()

  await page.getByRole('button', { name: 'Editar categoria de Uber' }).click()
  await page.getByRole('button', { name: 'Categorizar Uber como Alimentação' }).click()

  // Não usa page.getByText('Alimentação') aqui: o chip de filtro de
  // categoria tem o mesmo texto, e o assert ficaria ambíguo (dois
  // elementos). Escopar pela linha da transação resolve isso.
  const linhaUber = page.getByTestId('linha-transacao').filter({ hasText: 'Uber' })
  await expect(linhaUber.getByText('Alimentação')).toBeVisible()
})
```

- [ ] **Step 2: Rodar o E2E**

Pré-requisito: `docker compose up -d` (o banco `echo_test` precisa existir — se ainda não existir, criar com `docker compose exec db createdb -U echo echo_test`).

Run: `npm run test:e2e`
Expected: 2 testes passando. Se falhar por seletor ambíguo, prefira adicionar um `aria-label` mais específico no componente (como já foi feito para os botões de categorizar) em vez de relaxar a asserção.

- [ ] **Step 3: Rodar a suíte completa**

Run: `npm run typecheck && npm test && npm run test:e2e`
Expected: tudo verde. Critério de conclusão do Sub-projeto 1 (spec, seção 7).

- [ ] **Step 4: Commit**

```bash
git add e2e/nucleo-financeiro.spec.ts
git commit -m "test: adiciona E2E de criar transação, filtrar e recategorizar"
```
