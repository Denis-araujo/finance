# Pipeline de ingestão — Fase 0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extrair o fluxo de importação hoje encadeado em `app/api/importacoes/upload/route.ts` para uma função pura `runIngestionPipeline` em `lib/ingest/`, sem nenhuma mudança de comportamento observável.

**Architecture:** `lib/ingest/pipeline.ts` recebe linhas já parseadas + contexto + `Porta` (funções de I/O injetadas) e devolve o que gravar — não fala com Prisma. `route.ts` vira um adaptador fino: auth, parsing de `multipart/form-data`, checagem de posse e chamada ao parser continuam nele; o resto (normalização de parcelamento, dedupe, match de regra, resolução de parcela) move para o pipeline.

**Tech Stack:** Next.js 16 (App Router), TypeScript strict, Prisma 7, Vitest. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-09-12-pipeline-fase0-design.md`

## Global Constraints

- **Sem mudança de comportamento.** A resposta HTTP do upload (`{ ok, importId, resumo: { importadas, duplicadas, malformadas } }`) continua idêntica. Nenhuma tela muda.
- **Sem mudança de schema Prisma.** Nenhuma migration nesta fase.
- **Antes de escrever qualquer código que toque `route.ts`, leia o guia relevante em `node_modules/next/dist/docs/`.** Esta versão do Next tem mudanças de API em relação ao que o modelo "lembra" — é exigência do `AGENTS.md` do projeto.
- Valores monetários são inteiros em centavos (`Int`), nunca ponto flutuante.
- `lib/import/` e `lib/ingest/` não importam React nem Prisma — funções puras sobre tipos de domínio.
- Componentes/Route Handlers nunca chamam Prisma direto — passam por `lib/db/`.
- TypeScript em modo `strict`. Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- **Funções puras são totais na própria lógica:** `runIngestionPipeline` nunca rejeita nem lança por causa da própria regra de negócio — nenhuma linha bem formada é descartada, toda linha vira `linhasParaGravar` ou conta em `duplicadas`, seguindo o padrão já usado em `lib/finance/`, `lib/import/`. Isso não cobre `portas.*` (I/O injetado, na prática chamadas a `lib/db/`): uma rejeição ali se propaga sem `try/catch` dentro do pipeline — mesma exposição que o `route.ts` já tinha antes desta fase, não uma regressão.
- **Nenhuma dependência nova no `package.json`.**
- Idioma: comentários em português; identificadores em inglês por padrão, português quando nomeiam conceito que o produto já chama em português (`runIngestionPipeline`, `Porta`, `ContextoIngestao` em português/inglês misto é a convenção já em uso — ver `matchRuleDoTipo`, `parseInstallmentLabel` ao lado de `chaveDuplicata`, `filtrarDuplicatas`).

---

### Task 1: Mover `lib/import/dedupe.ts` para `lib/ingest/dedupe.ts`

**Files:**
- Create: `lib/ingest/dedupe.ts`
- Create: `lib/ingest/dedupe.test.ts`
- Delete: `lib/import/dedupe.ts`
- Delete: `lib/import/dedupe.test.ts`
- Modify: `app/api/importacoes/upload/route.ts:9` (só o caminho do import)

**Interfaces:**
- Produces: `chaveDuplicata(t: TransacaoExistente): string`, `filtrarDuplicatas<T extends LinhaImportada>(linhas: T[], existentes: TransacaoExistente[]): { novas: T[]; duplicadas: number }`, `intervaloDeDatas<T extends LinhaImportada>(linhas: T[]): { de: Date; ate: Date } | null`, e o tipo `TransacaoExistente = { data: Date; valor: number; descricao: string }` — usados pela Task 3.

- [x] **Step 1: Criar `lib/ingest/dedupe.ts` com o mesmo conteúdo de `lib/import/dedupe.ts`**

```ts
import type { LinhaImportada } from '../import/tipos'

export interface TransacaoExistente {
  data: Date
  valor: number
  descricao: string
}

/**
 * Chave de identidade de uma transação para fins de importação: dia + valor
 * + descrição normalizada. Não inclui o `Identificador` do extrato porque a
 * fatura não tem campo equivalente — uma chave diferente por formato
 * significaria dois comportamentos de dedupe para explicar e testar.
 *
 * Só o dia entra, não a hora: transação importada é sempre meia-noite UTC,
 * mas uma lançada manualmente pelo usuário pode ter horário, e as duas
 * precisam colidir.
 */
export function chaveDuplicata(t: TransacaoExistente): string {
  const dia = t.data.toISOString().slice(0, 10)
  const descricao = t.descricao.trim().toLowerCase()
  return `${dia}|${t.valor}|${descricao}`
}

/**
 * Remove linhas que já existem no banco e, de quebra, linhas repetidas
 * dentro do próprio arquivo — reimportar um arquivo que já contém a mesma
 * compra duas vezes é indistinguível de uma duplicata real, e a spec
 * (seção 7) aceita descartar a segunda: duplicar saldo em silêncio é pior.
 */
export function filtrarDuplicatas<T extends LinhaImportada = LinhaImportada>(
  linhas: T[],
  existentes: TransacaoExistente[],
): { novas: T[]; duplicadas: number } {
  const vistas = new Set(existentes.map(chaveDuplicata))
  const novas: T[] = []
  let duplicadas = 0

  for (const linha of linhas) {
    const chave = chaveDuplicata(linha)
    if (vistas.has(chave)) {
      duplicadas++
      continue
    }
    vistas.add(chave)
    novas.push(linha)
  }

  return { novas, duplicadas }
}

/**
 * Limita a consulta de duplicatas ao período do arquivo, em vez de carregar
 * todas as transações da conta.
 */
export function intervaloDeDatas<T extends LinhaImportada = LinhaImportada>(
  linhas: T[],
): { de: Date; ate: Date } | null {
  if (linhas.length === 0) return null

  let de = linhas[0].data
  let ate = linhas[0].data
  for (const linha of linhas.slice(1)) {
    if (linha.data < de) de = linha.data
    if (linha.data > ate) ate = linha.data
  }

  return { de, ate }
}
```

Note: o caminho relativo do import muda de `'./tipos'` para `'../import/tipos'`, já que `LinhaImportada` continua morando em `lib/import/tipos.ts` (parsers não mudam de lugar).

- [x] **Step 2: Criar `lib/ingest/dedupe.test.ts` com o mesmo conteúdo de `lib/import/dedupe.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { chaveDuplicata, filtrarDuplicatas, intervaloDeDatas } from './dedupe'
import type { LinhaImportada } from '../import/tipos'

function linha(overrides: Partial<LinhaImportada> = {}): LinhaImportada {
  return {
    data: overrides.data ?? new Date('2026-07-20'),
    valor: overrides.valor ?? 3450,
    descricao: overrides.descricao ?? 'Supermercado',
    tipo: overrides.tipo ?? 'DESPESA',
  }
}

describe('chaveDuplicata', () => {
  it('produz a mesma chave para os mesmos dados', () => {
    expect(chaveDuplicata(linha())).toBe(chaveDuplicata(linha()))
  })

  it('ignora diferença de maiúsculas e espaço na descrição', () => {
    expect(chaveDuplicata(linha({ descricao: '  SUPERMERCADO ' }))).toBe(
      chaveDuplicata(linha({ descricao: 'supermercado' })),
    )
  })

  it('distingue valores diferentes', () => {
    expect(chaveDuplicata(linha({ valor: 100 }))).not.toBe(chaveDuplicata(linha({ valor: 200 })))
  })

  it('distingue datas diferentes', () => {
    expect(chaveDuplicata(linha({ data: new Date('2026-07-20') }))).not.toBe(
      chaveDuplicata(linha({ data: new Date('2026-07-21') })),
    )
  })

  it('ignora hora, considerando só o dia', () => {
    expect(chaveDuplicata(linha({ data: new Date('2026-07-20T23:30:00Z') }))).toBe(
      chaveDuplicata(linha({ data: new Date('2026-07-20T00:00:00Z') })),
    )
  })
})

describe('filtrarDuplicatas', () => {
  it('sem existentes, mantém tudo', () => {
    const resultado = filtrarDuplicatas([linha()], [])
    expect(resultado.novas).toHaveLength(1)
    expect(resultado.duplicadas).toBe(0)
  })

  it('descarta linha que já existe', () => {
    const resultado = filtrarDuplicatas(
      [linha()],
      [{ data: new Date('2026-07-20'), valor: 3450, descricao: 'Supermercado' }],
    )
    expect(resultado.novas).toHaveLength(0)
    expect(resultado.duplicadas).toBe(1)
  })

  it('mantém linha parecida mas com valor diferente', () => {
    const resultado = filtrarDuplicatas(
      [linha({ valor: 3450 })],
      [{ data: new Date('2026-07-20'), valor: 9999, descricao: 'Supermercado' }],
    )
    expect(resultado.novas).toHaveLength(1)
    expect(resultado.duplicadas).toBe(0)
  })

  it('trata duas linhas idênticas dentro do mesmo arquivo como duplicata', () => {
    const resultado = filtrarDuplicatas([linha(), linha()], [])
    expect(resultado.novas).toHaveLength(1)
    expect(resultado.duplicadas).toBe(1)
  })
})

describe('intervaloDeDatas', () => {
  it('retorna null para lista vazia', () => {
    expect(intervaloDeDatas([])).toBeNull()
  })

  it('retorna a menor e a maior data', () => {
    const intervalo = intervaloDeDatas([
      linha({ data: new Date('2026-07-20') }),
      linha({ data: new Date('2026-07-01') }),
      linha({ data: new Date('2026-07-31') }),
    ])
    expect(intervalo).toEqual({ de: new Date('2026-07-01'), ate: new Date('2026-07-31') })
  })
})
```

- [x] **Step 3: Rodar o teste no novo caminho e confirmar que passa**

Run: `npx vitest run lib/ingest/dedupe.test.ts`
Expected: PASS (11 testes) — é uma cópia exata, deve passar de primeira.

- [x] **Step 4: Apagar os arquivos antigos**

```bash
rm lib/import/dedupe.ts lib/import/dedupe.test.ts
```

- [x] **Step 5: Atualizar o import em `route.ts`**

Em `app/api/importacoes/upload/route.ts:9`, troque:

```ts
import { filtrarDuplicatas, intervaloDeDatas } from '@/lib/import/dedupe'
```

por:

```ts
import { filtrarDuplicatas, intervaloDeDatas } from '@/lib/ingest/dedupe'
```

- [x] **Step 6: Rodar typecheck e a suíte inteira**

Run: `npm run typecheck && npx vitest run`
Expected: PASS, sem erro de módulo não encontrado (`@/lib/import/dedupe` não é mais referenciado em nenhum lugar).

- [x] **Step 7: Commit**

```bash
git add lib/ingest/dedupe.ts lib/ingest/dedupe.test.ts app/api/importacoes/upload/route.ts
git rm lib/import/dedupe.ts lib/import/dedupe.test.ts
git commit -m "refactor: move lib/import/dedupe para lib/ingest/dedupe"
```

---

### Task 2: Criar `lib/ingest/types.ts` e realocar `DestinoImportacao`/`LinhaParaGravar`

**Files:**
- Create: `lib/ingest/types.ts`
- Modify: `lib/db/imports.ts:1-35` (remove as definições locais de `DestinoImportacao` e `LinhaParaGravar`, importa de `lib/ingest/types`)
- Modify: `lib/db/installments.ts:1-24` (remove a definição local de `FindOrCreateInstallmentInput`, importa de `lib/ingest/types` — mesma razão de circularidade que `DestinoImportacao`/`LinhaParaGravar`)
- Modify: `app/api/importacoes/upload/route.ts:12-17` (importa `DestinoImportacao` e `LinhaParaGravar` de `lib/ingest/types` em vez de `lib/db/imports`; `LinhaParaGravar` sai só na Task 4)

**Interfaces:**
- Consumes: `TransacaoExistente` de `./dedupe` (Task 1); `LinhaImportada` de `@/lib/import/tipos`; `RegraAplicavel` de `@/lib/import/categoryRules`.
- Produces: `DestinoImportacao`, `LinhaParaGravar`, `Porta`, `ContextoIngestao`, `ResultadoIngestao`, `FindOrCreateInstallmentInput` — usados pela Task 3 e pela Task 4 (`FindOrCreateInstallmentInput` também por `lib/db/installments.ts`, que passa a importá-lo em vez de declará-lo).

Por que `DestinoImportacao` muda de arquivo: se `lib/ingest/types.ts` importasse o tipo de `lib/db/imports.ts` (que por sua vez precisa importar `LinhaParaGravar` de volta de `lib/ingest/types.ts`), os dois arquivos importariam um do outro — um import circular, mesmo que só de tipos. Definir os dois tipos do lado de `lib/ingest/` e `lib/db/imports.ts` importar de lá (mesma direção que já usa para `LinhaImportada`, de `lib/import/tipos.ts`) evita a circularidade.

Pela mesma razão, `FindOrCreateInstallmentInput` (usado pela assinatura de `findOrCreateInstallment` dentro de `Porta`) nasce declarado aqui, em `lib/ingest/types.ts`, em vez de importado de `lib/db/installments.ts`: `lib/ingest` não depende de `lib/db` em nenhuma direção — só `lib/db` importa de `lib/ingest`, nunca o contrário (regra da Fundação). `lib/db/installments.ts` passa a importar este tipo daqui.

- [x] **Step 1: Criar `lib/ingest/types.ts`**

```ts
import type { LinhaImportada } from '@/lib/import/tipos'
import type { RegraAplicavel } from '@/lib/import/categoryRules'
import type { TransacaoExistente } from './dedupe'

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
 * Modela o XOR conta/cartão no nível de tipo: só é possível construir um
 * destino com um dos dois, o que evita depender só da CHECK do banco.
 */
export type DestinoImportacao =
  | { accountId: string; creditCardId?: undefined }
  | { accountId?: undefined; creditCardId: string }

/**
 * Linha pronta para `createImportComLinhas` gravar: já passou por dedupe,
 * categorização e (quando aplicável) resolução de parcela.
 */
export type LinhaParaGravar = LinhaImportada & {
  categoryId: string | null
  /** Preenchido só quando a linha é parcela de uma compra parcelada. */
  installmentId?: string | null
}

/** Funções de I/O injetadas pelo chamador — mantém o pipeline puro. */
export type Porta = {
  buscarExistentesNoPeriodo: (
    userId: string,
    destino: DestinoImportacao,
    de: Date,
    ate: Date,
  ) => Promise<TransacaoExistente[]>
  listUserRules: (userId: string) => Promise<(RegraAplicavel & { tipoCategoria: string })[]>
  findOrCreateInstallment: (input: FindOrCreateInstallmentInput) => Promise<string>
}

export type ContextoIngestao = {
  userId: string
  destino: DestinoImportacao
  tipoImportacao: 'extrato' | 'fatura'
}

export type ResultadoIngestao = {
  linhasParaGravar: LinhaParaGravar[]
  duplicadas: number
}
```

- [x] **Step 2: Atualizar `lib/db/imports.ts` para importar os tipos em vez de declará-los**

Em `lib/db/imports.ts`, troque:

```ts
import type { Import, Prisma } from '@prisma/client'
import type { LinhaImportada } from '@/lib/import/tipos'
import { prisma } from './client'
```

por:

```ts
import type { Import, Prisma } from '@prisma/client'
import type { DestinoImportacao, LinhaParaGravar } from '@/lib/ingest/types'
import { prisma } from './client'
```

E remova as duas definições que agora vieram do import (o resto do arquivo — `CriarImportInput`, `createImportComLinhas`, etc. — não muda, só passa a referenciar os tipos importados):

```ts
// REMOVER estas duas declarações — mesma forma, agora vêm de lib/ingest/types:
export type DestinoImportacao =
  | { accountId: string; creditCardId?: undefined }
  | { accountId?: undefined; creditCardId: string }

export type LinhaParaGravar = LinhaImportada & {
  categoryId: string | null
  installmentId?: string | null
}
```

- [x] **Step 3: Atualizar `lib/db/installments.ts` para importar `FindOrCreateInstallmentInput` em vez de declará-lo**

Em `lib/db/installments.ts`, troque:

```ts
import { dayInMonth } from '@/lib/finance/invoice'
import { prisma } from './client'

export interface FindOrCreateInstallmentInput {
  userId: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  currentNumber: number
  transactionDate: Date
}
```

por:

```ts
import { dayInMonth } from '@/lib/finance/invoice'
import type { FindOrCreateInstallmentInput } from '@/lib/ingest/types'
import { prisma } from './client'
```

(o resto do arquivo não muda, só passa a referenciar o tipo importado.)

- [x] **Step 4: Atualizar o import em `route.ts`**

Em `app/api/importacoes/upload/route.ts:12-17`, troque:

```ts
import {
  buscarExistentesNoPeriodo,
  createImportComLinhas,
  type DestinoImportacao,
  type LinhaParaGravar,
} from '@/lib/db/imports'
```

por:

```ts
import { buscarExistentesNoPeriodo, createImportComLinhas } from '@/lib/db/imports'
import type { DestinoImportacao, LinhaParaGravar } from '@/lib/ingest/types'
```

`LinhaParaGravar` continua importado aqui — `route.ts` ainda o usa (`const linhas: LinhaParaGravar[] = []`) até a Task 4 extrair esse trecho inteiro para o pipeline. O que muda nesta task é só a origem do tipo, de `lib/db/imports` para `lib/ingest/types` (fechando a mesma circularidade evitada para `DestinoImportacao`); a Task 4 remove esse import por completo quando reescreve o arquivo.

- [x] **Step 5: Rodar typecheck**

Run: `npm run typecheck`
Expected: PASS. Se aparecer erro de tipo circular ou "cannot find module", confira o Step 1 (import de `./dedupe`, não `../import/dedupe`). Se aparecer `Cannot find name 'LinhaParaGravar'` em `route.ts`, confira o Step 4 — o import não pode ser removido nesta task, só re-apontado.

- [x] **Step 6: Rodar a suíte inteira**

Run: `npx vitest run`
Expected: PASS — nenhuma asserção de teste depende da localização destes tipos, só da forma dos dados.

- [x] **Step 7: Commit**

```bash
git add lib/ingest/types.ts lib/db/imports.ts lib/db/installments.ts app/api/importacoes/upload/route.ts
git commit -m "refactor: cria lib/ingest/types.ts, realoca DestinoImportacao e LinhaParaGravar"
```

---

### Task 3: Implementar `runIngestionPipeline` em `lib/ingest/pipeline.ts` (TDD)

**Files:**
- Create: `lib/ingest/pipeline.ts`
- Create: `lib/ingest/pipeline.test.ts`

**Interfaces:**
- Consumes: `filtrarDuplicatas`, `intervaloDeDatas` de `./dedupe` (Task 1); `Porta`, `ContextoIngestao`, `ResultadoIngestao`, `LinhaParaGravar` de `./types` (Task 2); `parseInstallmentLabel`, `InstallmentLabel` de `@/lib/import/parcelamento`; `matchRuleDoTipo` de `@/lib/import/categoryRules`; `LinhaImportada` de `@/lib/import/tipos`.
- Produces: `runIngestionPipeline(linhas: LinhaImportada[], contexto: ContextoIngestao, portas: Porta): Promise<ResultadoIngestao>` — consumido pela Task 4.

- [x] **Step 1: Escrever `lib/ingest/pipeline.test.ts` (falha esperada — `pipeline.ts` ainda não existe)**

```ts
import { describe, it, expect, vi } from 'vitest'
import { runIngestionPipeline } from './pipeline'
import type { Porta } from './types'
import type { LinhaImportada } from '@/lib/import/tipos'

function linha(overrides: Partial<LinhaImportada> = {}): LinhaImportada {
  return {
    data: overrides.data ?? new Date('2026-07-20'),
    valor: overrides.valor ?? 3450,
    descricao: overrides.descricao ?? 'Supermercado',
    tipo: overrides.tipo ?? 'DESPESA',
  }
}

function fakePortas(overrides: Partial<Porta> = {}): Porta {
  return {
    buscarExistentesNoPeriodo: vi.fn().mockResolvedValue([]),
    listUserRules: vi.fn().mockResolvedValue([]),
    findOrCreateInstallment: vi.fn().mockResolvedValue('installment-fake-id'),
    ...overrides,
  }
}

describe('runIngestionPipeline', () => {
  it('extrato simples: sem regra, sem duplicata, sem parcelamento', async () => {
    const portas = fakePortas()

    const resultado = await runIngestionPipeline(
      [linha()],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.duplicadas).toBe(0)
    expect(resultado.linhasParaGravar).toHaveLength(1)
    expect(resultado.linhasParaGravar[0]).toMatchObject({
      descricao: 'Supermercado',
      valor: 3450,
      categoryId: null,
    })
  })

  it('fatura com "Parcela N/M" limpa a descrição e resolve o installmentId via a Porta', async () => {
    const portas = fakePortas()

    const resultado = await runIngestionPipeline(
      [linha({ descricao: 'Loja - Parcela 2/5', valor: 10000 })],
      { userId: 'user-1', destino: { creditCardId: 'cartao-1' }, tipoImportacao: 'fatura' },
      portas,
    )

    expect(resultado.linhasParaGravar).toHaveLength(1)
    expect(resultado.linhasParaGravar[0].descricao).toBe('Loja')
    expect(resultado.linhasParaGravar[0].installmentId).toBe('installment-fake-id')
    expect(portas.findOrCreateInstallment).toHaveBeenCalledWith({
      userId: 'user-1',
      creditCardId: 'cartao-1',
      description: 'Loja',
      totalCount: 5,
      installmentAmount: 10000,
      currentNumber: 2,
      transactionDate: linha().data,
    })
  })

  it('extrato com "Parcela N/M" no texto não aciona parcelamento (guarda de tipoImportacao)', async () => {
    const portas = fakePortas()

    const resultado = await runIngestionPipeline(
      [linha({ descricao: 'Loja - Parcela 2/5' })],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.linhasParaGravar[0].descricao).toBe('Loja - Parcela 2/5')
    expect(resultado.linhasParaGravar[0].installmentId).toBeUndefined()
    expect(portas.findOrCreateInstallment).not.toHaveBeenCalled()
  })

  it('descarta linha que já existe no período, contando como duplicada', async () => {
    const portas = fakePortas({
      buscarExistentesNoPeriodo: vi
        .fn()
        .mockResolvedValue([{ data: new Date('2026-07-20'), valor: 3450, descricao: 'Supermercado' }]),
    })

    const resultado = await runIngestionPipeline(
      [linha()],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.duplicadas).toBe(1)
    expect(resultado.linhasParaGravar).toHaveLength(0)
  })

  it('linha sem CategoryRule que a alcance nasce com categoryId null', async () => {
    const portas = fakePortas({
      listUserRules: vi.fn().mockResolvedValue([
        { padraoDescricao: 'outra loja', categoryId: 'categoria-x', ativa: true, tipoCategoria: 'DESPESA' },
      ]),
    })

    const resultado = await runIngestionPipeline(
      [linha()],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.linhasParaGravar[0].categoryId).toBeNull()
  })

  it('aplica a regra do usuário cujo padrão bate com a descrição', async () => {
    const portas = fakePortas({
      listUserRules: vi.fn().mockResolvedValue([
        { padraoDescricao: 'supermercado', categoryId: 'categoria-mercado', ativa: true, tipoCategoria: 'DESPESA' },
      ]),
    })

    const resultado = await runIngestionPipeline(
      [linha()],
      { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' },
      portas,
    )

    expect(resultado.linhasParaGravar[0].categoryId).toBe('categoria-mercado')
  })
})
```

- [x] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx vitest run lib/ingest/pipeline.test.ts`
Expected: FAIL com erro de módulo não encontrado (`Cannot find module './pipeline'` ou equivalente) — `pipeline.ts` ainda não existe.

- [x] **Step 3: Implementar `lib/ingest/pipeline.ts`**

```ts
import { parseInstallmentLabel, type InstallmentLabel } from '@/lib/import/parcelamento'
import { matchRuleDoTipo } from '@/lib/import/categoryRules'
import type { LinhaImportada } from '@/lib/import/tipos'
import { filtrarDuplicatas, intervaloDeDatas } from './dedupe'
import type { ContextoIngestao, LinhaParaGravar, Porta, ResultadoIngestao } from './types'

type LinhaComRotulo = LinhaImportada & { installmentLabel: InstallmentLabel | null }

/**
 * Orquestra o que hoje estava encadeado em
 * `app/api/importacoes/upload/route.ts`: normalização de parcelamento,
 * dedupe, categorização por regra e resolução de parcela — devolvendo o
 * que `createImportComLinhas` precisa gravar. Não fala com o banco: toda
 * leitura/escrita entra por `portas`, o que o mantém puro e testável sem
 * HTTP.
 *
 * Extraído na Fase 0 do roadmap de ingestão
 * (docs/superpowers/specs/2026-09-09-pipeline-enriquecimento-design.md).
 * Sem mudança de comportamento em relação ao route.ts anterior.
 *
 * Não rejeita nem lança por lógica própria — nenhuma linha bem formada é
 * descartada, toda linha vira `linhasParaGravar` ou conta em `duplicadas` —,
 * mas propaga (sem `try/catch`) qualquer rejeição vinda de `portas.*` (I/O
 * injetado pelo chamador), em vez de engoli-la.
 */
export async function runIngestionPipeline(
  linhas: LinhaImportada[],
  contexto: ContextoIngestao,
  portas: Porta,
): Promise<ResultadoIngestao> {
  // A detecção de parcelamento só roda em fatura: "Parcela 2/5" num extrato
  // de conta é coincidência textual, e um Installment precisa de um
  // creditCardId, que a importação de extrato não tem.
  //
  // Isso roda ANTES da deduplicação, e não depois: a linha que fica gravada
  // no banco tem a descrição já sem o sufixo " - Parcela N/M", então a
  // chave de dedupe precisa comparar contra essa MESMA descrição limpa. Se
  // a limpeza acontecesse só depois do dedupe, reimportar a mesma fatura
  // compararia a descrição CRUA (com sufixo) contra o que já está gravado
  // (sem sufixo) — a chave nunca bateria, e cada reimportação duplicaria a
  // compra parcelada em silêncio.
  const linhasComRotulo: LinhaComRotulo[] = linhas.map((linha) => {
    const installmentLabel =
      contexto.tipoImportacao === 'fatura' && contexto.destino.creditCardId
        ? parseInstallmentLabel(linha.descricao)
        : null

    if (!installmentLabel) return { ...linha, installmentLabel: null }

    return { ...linha, descricao: installmentLabel.cleanDescription, installmentLabel }
  })

  const intervalo = intervaloDeDatas(linhasComRotulo)
  const existentes = intervalo
    ? await portas.buscarExistentesNoPeriodo(
        contexto.userId,
        contexto.destino,
        intervalo.de,
        intervalo.ate,
      )
    : []
  const { novas, duplicadas } = filtrarDuplicatas(linhasComRotulo, existentes)

  const regras = await portas.listUserRules(contexto.userId)

  // Loop sequencial, não `Promise.all`: `findOrCreateInstallment` é um
  // `findFirst` + `create` sem constraint única por trás, então não é
  // atômico. Duas linhas da MESMA fatura com a mesma chave de agrupamento
  // (cartão, descrição limpa, total de parcelas) — por exemplo, duas
  // parcelas da mesma compra num único arquivo — poderiam passar pelo
  // `findFirst` ao mesmo tempo, nenhuma achar a outra, e ambas criarem um
  // `Installment` novo. Esperar cada chamada terminar antes da próxima
  // fecha essa corrida.
  const linhasParaGravar: LinhaParaGravar[] = []
  for (const linha of novas) {
    const categoryId = matchRuleDoTipo(linha.descricao, linha.tipo, regras)

    if (!linha.installmentLabel || !contexto.destino.creditCardId) {
      linhasParaGravar.push({ ...linha, categoryId })
      continue
    }

    const installmentId = await portas.findOrCreateInstallment({
      userId: contexto.userId,
      creditCardId: contexto.destino.creditCardId,
      description: linha.installmentLabel.cleanDescription,
      totalCount: linha.installmentLabel.total,
      installmentAmount: linha.valor,
      currentNumber: linha.installmentLabel.current,
      transactionDate: linha.data,
    })

    linhasParaGravar.push({ ...linha, categoryId, installmentId })
  }

  return { linhasParaGravar, duplicadas }
}
```

- [x] **Step 4: Rodar o teste e confirmar que passa**

Run: `npx vitest run lib/ingest/pipeline.test.ts`
Expected: PASS (6 testes).

- [x] **Step 5: Rodar typecheck e a suíte inteira**

Run: `npm run typecheck && npx vitest run`
Expected: PASS.

- [x] **Step 6: Commit**

```bash
git add lib/ingest/pipeline.ts lib/ingest/pipeline.test.ts
git commit -m "feat: implementa runIngestionPipeline em lib/ingest/pipeline.ts"
```

---

### Task 4: Reescrever `route.ts` como adaptador fino sobre o pipeline

**Files:**
- Modify: `app/api/importacoes/upload/route.ts` (arquivo inteiro)

**Interfaces:**
- Consumes: `runIngestionPipeline` de `@/lib/ingest/pipeline` (Task 3); `Porta`, `DestinoImportacao` de `@/lib/ingest/types` (Task 2); `buscarExistentesNoPeriodo`, `createImportComLinhas` de `@/lib/db/imports`; `listCategoryRules` de `@/lib/db/categoryRules`; `findOrCreateInstallment` de `@/lib/db/installments`; `parseNubankExtrato`, `parseNubankFatura` de `lib/import/` (inalterados).
- Produces: `POST(request: Request): Promise<Response>` — mesmo contrato HTTP de antes; nada consome isso dentro do código (é o endpoint), mas `app/api/importacoes/upload/route.test.ts` e `e2e/importacao.spec.ts` batem nele.

**Antes de mexer neste arquivo:** leia o guia de Route Handlers em `node_modules/next/dist/docs/` (exigência do `AGENTS.md` do projeto — esta versão do Next pode ter mudado a API em relação ao que já foi visto).

- [x] **Step 1: Substituir todo o conteúdo de `app/api/importacoes/upload/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/db/client'
import { parseNubankExtrato } from '@/lib/import/nubankExtrato'
import { parseNubankFatura } from '@/lib/import/nubankFatura'
import { listCategoryRules } from '@/lib/db/categoryRules'
import { findOrCreateInstallment } from '@/lib/db/installments'
import { buscarExistentesNoPeriodo, createImportComLinhas } from '@/lib/db/imports'
import { runIngestionPipeline } from '@/lib/ingest/pipeline'
import type { DestinoImportacao, Porta } from '@/lib/ingest/types'

const TAMANHO_MAXIMO = 5 * 1024 * 1024

const schemaCampos = z.object({
  tipoImportacao: z.enum(['extrato', 'fatura']),
  destinoId: z.string().min(1),
})

/**
 * Adapta `listCategoryRules` ao formato que `matchRuleDoTipo` espera: achata
 * `category.tipo` (forma aninhada do Prisma) em `tipoCategoria`, para o
 * pipeline puro não precisar conhecer a forma do include.
 */
async function listUserRules(userId: string) {
  const regras = await listCategoryRules(userId)
  return regras.map((r) => ({ ...r, tipoCategoria: r.category.tipo }))
}

/**
 * Implementações reais da `Porta` — as mesmas funções de `lib/db/` que o
 * handler já importava antes da extração do pipeline (Fase 0 do roadmap de
 * ingestão).
 */
const portas: Porta = {
  buscarExistentesNoPeriodo,
  listUserRules,
  findOrCreateInstallment,
}

/**
 * Upload é Route Handler e não Server Action porque `multipart/form-data`
 * com arquivo é exatamente o caso que a Fundação (seção 6) reservou para
 * endpoint HTTP de verdade.
 *
 * Todo o trabalho acontece de forma síncrona nesta requisição: extratos
 * pessoais têm centenas de linhas, e uma fila só adicionaria infraestrutura
 * sem resolver um problema real (ver spec, seção 4).
 *
 * O adaptador cuida só do que é HTTP/sessão: autenticação, leitura do
 * formulário, checagem de posse e a chamada ao parser. O resto —
 * normalização de parcelamento, dedupe, categorização e resolução de
 * parcela — mora em `runIngestionPipeline` (lib/ingest/), puro e testável
 * sem subir este handler.
 */
export async function POST(request: Request) {
  const sessao = await auth()
  if (!sessao?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Sessão expirada.' }, { status: 401 })
  }
  const userId = sessao.user.id

  const form = await request.formData()
  const arquivo = form.get('arquivo')
  const parsedCampos = schemaCampos.safeParse({
    tipoImportacao: form.get('tipoImportacao'),
    destinoId: form.get('destinoId'),
  })

  if (!parsedCampos.success) {
    return NextResponse.json({ ok: false, error: 'Escolha o tipo e o destino.' }, { status: 400 })
  }
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return NextResponse.json({ ok: false, error: 'Envie um arquivo CSV.' }, { status: 400 })
  }
  if (arquivo.size > TAMANHO_MAXIMO) {
    return NextResponse.json(
      { ok: false, error: 'O arquivo é grande demais (máximo 5 MB).' },
      { status: 400 },
    )
  }

  const { tipoImportacao, destinoId } = parsedCampos.data

  // Checagem de posse antes de qualquer parse: mesma razão de
  // `createTransaction` — a UI só oferece as contas do usuário, mas uma
  // chamada direta ao endpoint não passa pela UI.
  let destino: DestinoImportacao
  if (tipoImportacao === 'extrato') {
    const conta = await prisma.account.count({ where: { id: destinoId, userId } })
    if (conta === 0) {
      return NextResponse.json({ ok: false, error: 'Conta não encontrada.' }, { status: 404 })
    }
    destino = { accountId: destinoId }
  } else {
    const cartao = await prisma.creditCard.count({ where: { id: destinoId, userId } })
    if (cartao === 0) {
      return NextResponse.json({ ok: false, error: 'Cartão não encontrado.' }, { status: 404 })
    }
    destino = { creditCardId: destinoId }
  }

  const conteudo = await arquivo.text()
  const resultado =
    tipoImportacao === 'extrato' ? parseNubankExtrato(conteudo) : parseNubankFatura(conteudo)

  if (!resultado.ok) {
    return NextResponse.json({ ok: false, error: resultado.erro }, { status: 400 })
  }

  const { linhasParaGravar, duplicadas } = await runIngestionPipeline(
    resultado.linhas,
    { userId, destino, tipoImportacao },
    portas,
  )

  try {
    const importId = await createImportComLinhas({
      userId,
      nomeArquivo: arquivo.name,
      formato: 'csv',
      destino,
      totalLinhas: resultado.linhas.length + resultado.malformadas,
      linhas: linhasParaGravar,
    })

    return NextResponse.json({
      ok: true,
      importId,
      resumo: {
        importadas: linhasParaGravar.length,
        duplicadas,
        malformadas: resultado.malformadas,
      },
    })
  } catch (erro) {
    // `createImportComLinhas` é atômica, então uma falha aqui não deixa
    // Import nem Transaction órfãos — mas `findOrCreateInstallment` já
    // rodou (dentro do pipeline) antes deste try, fora dessa transação. Um
    // `Installment` pode, então, persistir mesmo que a gravação do import
    // falhe logo em seguida. O impacto é baixo: `listInstallments` já
    // filtra parcelamentos sem nenhuma transação CONFIRMADA, e uma
    // importação futura reaproveita o registro em vez de criar outro
    // (mesma chave de agrupamento) — ver P5 do roadmap de ingestão.
    console.error('Falha ao gravar importação', erro)
    return NextResponse.json(
      { ok: false, error: 'Não foi possível gravar a importação.' },
      { status: 500 },
    )
  }
}
```

- [x] **Step 2: Rodar o teste de integração do endpoint**

Requer Postgres local: `docker compose up -d` (se ainda não estiver rodando) e o banco `echo_test` migrado — ver README, seção "Testes end-to-end".

Run: `npx vitest run app/api/importacoes/upload/route.test.ts`
Expected: PASS (4 testes) — mesmo comportamento de antes, exercitado através do adaptador novo.

- [x] **Step 3: Rodar typecheck e a suíte inteira**

Run: `npm run typecheck && npx vitest run`
Expected: PASS.

- [x] **Step 4: Rodar o E2E de importação**

Run: `npm run test:e2e -- importacao`
Expected: PASS. Confirma o fluxo ponta a ponta (upload → revisão → confirmação) através do navegador, sem nenhuma mudança de UX.

- [x] **Step 5: Commit**

```bash
git add app/api/importacoes/upload/route.ts
git commit -m "refactor: route.ts de upload vira adaptador fino sobre runIngestionPipeline"
```

---

## Nota final

Depois deste plano, `lib/ingest/` existe como camada nomeada e testável sem HTTP — destrava P1, P3 e P4 do roadmap (`docs/superpowers/specs/2026-09-09-pipeline-enriquecimento-design.md`, seção 2.5). A Fase 1 (`Merchant` + normalização + resolução) é o próximo ciclo spec → plano → implementação, e parte deste mesmo `lib/ingest/`.
