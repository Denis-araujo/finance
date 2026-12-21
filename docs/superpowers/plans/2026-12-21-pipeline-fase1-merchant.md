# Pipeline de ingestão — Fase 1 (Merchant) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar a cada linha importada um `Merchant` (estabelecimento) estável por usuário, derivado da descrição por uma normalização conservadora, sem nenhuma mudança visível.

**Architecture:** `normalizeMerchantKey` (pura, `lib/ingest/normalization.ts`) transforma a descrição em chave. `findOrCreateMerchant` (`lib/db/merchants.ts`) resolve a chave num `Merchant` usando a unique `(userId, merchantKey)`. O pipeline chama a normalização e resolve via uma nova porta, com cache por execução; `createImportComLinhas` grava `merchantId`. A categorização não muda.

**Tech Stack:** Next.js 16 (App Router), TypeScript strict, Prisma 7 + Postgres 16, Vitest, Playwright. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-21-pipeline-fase1-merchant-design.md` — leia antes de começar; este plano argumenta a partir dele.

## Global Constraints

- **Nenhuma mudança visível.** Resposta do upload (`{ ok, importId, resumo: { importadas, duplicadas, malformadas } }`), dedupe, categorização, parcelamento e telas ficam idênticos. Nenhum spec E2E é alterado.
- **Categorização inalterada:** o pipeline continua chamando `matchRuleDoTipo(linha.descricao, linha.tipo, regras)`. Nada de `userRuleProvider`, nada de `MerchantKnowledge` nesta fase.
- **Chave de dedupe inalterada** (`destino + data + valor + descricao`). Merchant não entra no dedupe.
- **Migração estritamente aditiva.** Nenhuma coluna existente muda.
- `lib/ingest/` não importa Prisma nem React. Banco só via `Porta`.
- Só `lib/db/` fala com o banco.
- **Erro de porta propaga**, sem `try/catch` no pipeline (spec §5.4 item 5).
- **Lista de prefixos de adquirente é exatamente:** `PAG*`, `IFD*`, `MP*`, `PG*`, `PP*`, `EC*`, `SUMUP*`, `MERCADOPAGO*` (com ou sem espaço antes do `*`). Não acrescentar nenhum.
- **Cidade por extenso ou truncada no fim NÃO é removida**; só ` <UF>` (uma das 27 siglas) precedida de espaço.
- Antes de tocar `route.ts`, leia o guia relevante em `node_modules/next/dist/docs/` (exigência do `AGENTS.md`).
- TypeScript `strict`. Sem `any`, sem `@ts-ignore` sem justificativa.
- Comentários em português; identificadores no padrão do arquivo vizinho (inglês por padrão).
- Testes de integração usam o banco `echo_test` (já fixado em `vitest.config.ts`). Toda migration nova precisa ser aplicada nele também: `DATABASE_URL="postgresql://echo:echo_local@localhost:5432/echo_test?schema=public" npx prisma migrate deploy`.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

Entradas que o spec implica e que uma pessoa real vai encontrar; cada uma tem teste na task dona:

1. **Mesma loja com caixa/acento diferentes** (`Compra no debito - IFD*IFOOD`, `compra no débito - ifd*ifood`) → mesma chave `ifood`. Teste na Task 1.
2. **UF em minúsculas** (`padaria sao jose sp`) → mesma chave que `Padaria São José SP`. Teste na Task 1.
3. **Descrição só com espaços, emoji ou pontuação** → `null`, e a linha é gravada com `merchantId: null` sem quebrar a importação. Testes nas Tasks 1 e 3.
4. **Linha de RECEITA** (estorno, Pix recebido) também ganha merchant. Teste na Task 3.
5. **Reimportar o mesmo arquivo**: as duplicadas não chamam a porta de merchant e nenhum merchant novo é criado. Teste na Task 3.

---

### Task 1: `normalizeMerchantKey` (pura, TDD)

**Files:**
- Create: `lib/ingest/normalization.ts`
- Test: `lib/ingest/normalization.test.ts`

**Interfaces:**
- Produces: `export function normalizeMerchantKey(descricao: string): string | null` em `lib/ingest/normalization.ts`.

- [x] **Step 1: Escrever `lib/ingest/normalization.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { normalizeMerchantKey } from './normalization'

describe('normalizeMerchantKey', () => {
  it.each([
    // formato presumido — confirmar com export real (ver spec Fase 1 §6)
    ['IFD*IFOOD', 'ifood'],
    ['PAG*IFOOD', 'ifood'],
    ['PG *IFOOD', 'ifood'],
    ['Compra no débito - IFD*IFOOD', 'ifood'],
    ['UBER EATS', 'uber eats'],
    ['UBER *TRIP', 'uber trip'],
    ['Uber', 'uber'],
    ['IFOOD *RESTAURANTE X', 'ifood restaurante x'],
    ['Padaria São José SP', 'padaria sao jose'],
    [
      'Transferência enviada pelo Pix - Fulano de Tal - •••.123.456-•• - BANCO X (0001) Agência: 1 Conta: 2-3',
      'fulano de tal',
    ],
    ['Transferência recebida pelo Pix - Fulano de Tal - •••.123.456-•• - BANCO X', 'fulano de tal'],
    ['NETFLIX.COM', 'netflix com'],
    ['Supermercado 0423', 'supermercado'],
    ['99FOOD', '99food'],
    ['Loja RIO DE JAN', 'loja rio de jan'], // cidade truncada NÃO é removida (spec §5.2 passo 4)
  ])('%s → %s', (entrada, esperado) => {
    expect(normalizeMerchantKey(entrada)).toBe(esperado)
  })

  it.each(['***', '12345', '   ', '🍕🍕', '- -'])('%j → null', (entrada) => {
    expect(normalizeMerchantKey(entrada)).toBeNull()
  })

  it('caixa e acento não mudam a chave (Review Focus 1)', () => {
    expect(normalizeMerchantKey('compra no débito - ifd*ifood')).toBe('ifood')
    expect(normalizeMerchantKey('Compra no debito - IFD*IFOOD')).toBe('ifood')
  })

  it('UF em minúsculas é removida igual (Review Focus 2)', () => {
    expect(normalizeMerchantKey('padaria sao jose sp')).toBe('padaria sao jose')
  })

  it('não junta estabelecimentos diferentes (anti-objetivo)', () => {
    expect(normalizeMerchantKey('UBER')).not.toBe(normalizeMerchantKey('UBER EATS'))
    expect(normalizeMerchantKey('IFOOD')).not.toBe(normalizeMerchantKey('IFOOD MERCADO'))
  })

  it('prefixo fora da lista fechada não é removido', () => {
    expect(normalizeMerchantKey('PICPAY*LOJA')).toBe('picpay loja')
  })

  it('separador " - " fora de Pix/transferência é mantido', () => {
    expect(normalizeMerchantKey('Casa - Grande Móveis')).toBe('casa grande moveis')
  })
})
```

- [x] **Step 2: Rodar e confirmar que falha**

Run: `npx vitest run lib/ingest/normalization.test.ts`
Expected: FAIL — `Cannot find module './normalization'`.

- [x] **Step 3: Implementar `normalizeMerchantKey(descricao: string): string | null` em `lib/ingest/normalization.ts`**

Segue os 8 passos do spec §5.2, nessa ordem, com três constantes exportáveis só dentro do módulo: prefixos de operação (os 8 do passo 1, comparados sem diferenciar caixa e acento), prefixos de adquirente (a lista fechada das Global Constraints) e as 27 UFs (`AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO`). O passo 2 (manter só o primeiro segmento antes de ` - `) só roda quando o prefixo removido no passo 1 é de Pix/transferência. Comentário no topo do arquivo apontando para spec §5.2 e §6.

- [x] **Step 4: Rodar e confirmar que passa**

Run: `npx vitest run lib/ingest/normalization.test.ts`
Expected: PASS, todos os casos.

- [x] **Step 5: Commit**

```bash
git add lib/ingest/normalization.ts lib/ingest/normalization.test.ts
git commit -m "feat: adiciona normalizeMerchantKey em lib/ingest/normalization.ts"
```

---

### Task 2: Schema `Merchant` + `findOrCreateMerchant`

**Files:**
- Modify: `prisma/schema.prisma` (modelo `Merchant`; `Transaction.merchantId` + relação + `@@index([merchantId])`; `User.merchants Merchant[]`)
- Create: `prisma/migrations/<timestamp>_merchant/migration.sql` (gerado)
- Create: `lib/db/merchants.ts`
- Test: `lib/db/merchants.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface FindOrCreateMerchantInput { userId: string; merchantKey: string; nomeExibicao: string }
  export async function findOrCreateMerchant(input: FindOrCreateMerchantInput): Promise<string> // merchant.id
  ```
  `FindOrCreateMerchantInput` é declarado em `lib/ingest/types.ts` (mesmo padrão de `FindOrCreateInstallmentInput`, evita o ciclo `lib/db`↔`lib/ingest`) e importado por `lib/db/merchants.ts`.

- [x] **Step 1: Alterar `prisma/schema.prisma` conforme spec §5.1, literalmente** (unique `[userId, merchantKey]`, `onDelete: Cascade` a partir de `User`, `onDelete: SetNull` em `Transaction.merchant`).

- [x] **Step 2: Gerar e aplicar a migration nos dois bancos**

Run: `npx prisma migrate dev --name merchant` e depois `DATABASE_URL="postgresql://echo:echo_local@localhost:5432/echo_test?schema=public" npx prisma migrate deploy`
Expected: `migration.sql` contém só `CREATE TABLE "Merchant"`, `ALTER TABLE "Transaction" ADD COLUMN "merchantId"`, índices e FKs — nenhum `DROP`/`ALTER COLUMN`. Abra o arquivo e confira.

- [x] **Step 3: Declarar `FindOrCreateMerchantInput` em `lib/ingest/types.ts`** (só o tipo; a porta entra na Task 3).

- [x] **Step 4: Escrever `lib/db/merchants.test.ts`** no padrão de `lib/db/installments.test.ts` (PrismaClient próprio com `PrismaPg` no `echo_test`, dois usuários em `beforeAll`, `deleteMany` em `afterAll`):

```ts
it('cria o merchant e devolve o id', async () => {
  const id = await findOrCreateMerchant({ userId: userA, merchantKey: 'ifood', nomeExibicao: 'IFD*IFOOD' })
  const m = await prisma.merchant.findUniqueOrThrow({ where: { id } })
  expect(m).toMatchObject({ userId: userA, merchantKey: 'ifood', nomeExibicao: 'IFD*IFOOD' })
})

it('chamada repetida devolve o mesmo id e não troca o nomeExibicao', async () => {
  const a = await findOrCreateMerchant({ userId: userA, merchantKey: 'uber', nomeExibicao: 'UBER' })
  const b = await findOrCreateMerchant({ userId: userA, merchantKey: 'uber', nomeExibicao: 'Uber outro' })
  expect(b).toBe(a)
  expect((await prisma.merchant.findUniqueOrThrow({ where: { id: a } })).nomeExibicao).toBe('UBER')
})

it('usuários diferentes com a mesma chave ganham merchants diferentes', async () => {
  const a = await findOrCreateMerchant({ userId: userA, merchantKey: 'netflix com', nomeExibicao: 'NETFLIX.COM' })
  const b = await findOrCreateMerchant({ userId: userB, merchantKey: 'netflix com', nomeExibicao: 'NETFLIX.COM' })
  expect(b).not.toBe(a)
})

it('chamadas concorrentes com a mesma chave criam um registro só', async () => {
  const input = { userId: userA, merchantKey: 'padaria sao jose', nomeExibicao: 'Padaria' }
  const ids = await Promise.all(Array.from({ length: 5 }, () => findOrCreateMerchant(input)))
  expect(new Set(ids).size).toBe(1)
  expect(await prisma.merchant.count({ where: { userId: userA, merchantKey: 'padaria sao jose' } })).toBe(1)
})

it('apagar o usuário apaga os merchants dele', async () => {
  const temp = await prisma.user.create({ data: { email: `merch-tmp-${Date.now()}@exemplo.com` } })
  await findOrCreateMerchant({ userId: temp.id, merchantKey: 'x', nomeExibicao: 'X' })
  await prisma.user.delete({ where: { id: temp.id } })
  expect(await prisma.merchant.count({ where: { userId: temp.id } })).toBe(0)
})
```

- [x] **Step 5: Rodar e confirmar que falha**

Run: `npx vitest run lib/db/merchants.test.ts`
Expected: FAIL — `Cannot find module './merchants'`.

- [x] **Step 6: Implementar `findOrCreateMerchant` em `lib/db/merchants.ts`** com `prisma.merchant.upsert({ where: { userId_merchantKey: … }, update: {}, create: … })`; se o teste de concorrência acusar `P2002`, capturar só esse código e devolver o `findUniqueOrThrow` (spec §5.3, §8).

- [x] **Step 7: Rodar e confirmar que passa; typecheck**

Run: `npx vitest run lib/db/merchants.test.ts && npm run typecheck`
Expected: PASS; typecheck sem erros.

- [x] **Step 8: Commit**

```bash
git add prisma/schema.prisma prisma/migrations lib/ingest/types.ts lib/db/merchants.ts lib/db/merchants.test.ts
git commit -m "feat: adiciona o modelo Merchant e findOrCreateMerchant"
```

---

### Task 3: Pipeline resolve o merchant e a importação grava `merchantId`

**Files:**
- Modify: `lib/ingest/types.ts` (`Porta`, `LinhaParaGravar`)
- Modify: `lib/ingest/pipeline.ts` (loop sobre `novas`; doc comment)
- Modify: `lib/ingest/pipeline.test.ts` (`fakePortas` + testes novos)
- Modify: `app/api/importacoes/upload/route.ts` (objeto `portas`)
- Modify: `lib/db/imports.ts` (`createImportComLinhas`)
- Modify: `app/api/importacoes/upload/route.test.ts` (teste novo)

**Interfaces:**
- Consumes: `normalizeMerchantKey` (Task 1); `findOrCreateMerchant`, `FindOrCreateMerchantInput` (Task 2).
- Produces:
  - `Porta.findOrCreateMerchant: (input: FindOrCreateMerchantInput) => Promise<string>`
  - `LinhaParaGravar.merchantId?: string | null`

- [x] **Step 1: Adicionar a porta e o campo em `lib/ingest/types.ts`; adicionar `findOrCreateMerchant: vi.fn().mockResolvedValue('merchant-fake-id')` em `fakePortas`.**

- [x] **Step 2: Escrever os testes novos em `lib/ingest/pipeline.test.ts`**

```ts
const extrato = { userId: 'user-1', destino: { accountId: 'conta-1' }, tipoImportacao: 'extrato' } as const

it('linha nova recebe merchantId resolvido pela chave normalizada', async () => {
  const portas = fakePortas()
  const r = await runIngestionPipeline([linha({ descricao: 'IFD*IFOOD' })], extrato, portas)
  expect(r.linhasParaGravar[0].merchantId).toBe('merchant-fake-id')
  expect(portas.findOrCreateMerchant).toHaveBeenCalledWith({
    userId: 'user-1', merchantKey: 'ifood', nomeExibicao: 'IFD*IFOOD',
  })
})

it('mesma chave no mesmo arquivo chama a porta uma vez só', async () => {
  const portas = fakePortas()
  await runIngestionPipeline(
    [linha({ descricao: 'IFD*IFOOD', valor: 100 }), linha({ descricao: 'PAG*IFOOD', valor: 200 })],
    extrato, portas,
  )
  expect(portas.findOrCreateMerchant).toHaveBeenCalledTimes(1)
})

it('descrição sem chave possível sai com merchantId null, sem chamar a porta (Review Focus 3)', async () => {
  const portas = fakePortas()
  const r = await runIngestionPipeline([linha({ descricao: '***' })], extrato, portas)
  expect(r.linhasParaGravar).toHaveLength(1)
  expect(r.linhasParaGravar[0].merchantId).toBeNull()
  expect(portas.findOrCreateMerchant).not.toHaveBeenCalled()
})

it('linha de RECEITA também ganha merchant (Review Focus 4)', async () => {
  const portas = fakePortas()
  const r = await runIngestionPipeline([linha({ descricao: 'NETFLIX.COM', tipo: 'RECEITA' })], extrato, portas)
  expect(r.linhasParaGravar[0].merchantId).toBe('merchant-fake-id')
})

it('linha duplicada não resolve merchant (Review Focus 5)', async () => {
  const l = linha({ descricao: 'IFD*IFOOD' })
  const portas = fakePortas({
    buscarExistentesNoPeriodo: vi.fn().mockResolvedValue([{ data: l.data, valor: l.valor, descricao: l.descricao }]),
  })
  const r = await runIngestionPipeline([l], extrato, portas)
  expect(r.duplicadas).toBe(1)
  expect(portas.findOrCreateMerchant).not.toHaveBeenCalled()
})

it('parcela usa a descrição já limpa para a chave e o nomeExibicao', async () => {
  const portas = fakePortas()
  await runIngestionPipeline(
    [linha({ descricao: 'Loja - Parcela 2/5' })],
    { userId: 'user-1', destino: { creditCardId: 'cartao-1' }, tipoImportacao: 'fatura' },
    portas,
  )
  expect(portas.findOrCreateMerchant).toHaveBeenCalledWith({ userId: 'user-1', merchantKey: 'loja', nomeExibicao: 'Loja' })
})

it('a categoria continua vindo da regra sobre a descrição, como antes', async () => {
  const portas = fakePortas({
    listUserRules: vi.fn().mockResolvedValue([
      { padraoDescricao: 'ifd*ifood', categoryId: 'cat-alim', ativa: true, tipoCategoria: 'DESPESA' },
    ]),
  })
  const r = await runIngestionPipeline([linha({ descricao: 'IFD*IFOOD' })], extrato, portas)
  expect(r.linhasParaGravar[0].categoryId).toBe('cat-alim')
})

it('erro da porta de merchant propaga', async () => {
  const portas = fakePortas({ findOrCreateMerchant: vi.fn().mockRejectedValue(new Error('db fora')) })
  await expect(runIngestionPipeline([linha()], extrato, portas)).rejects.toThrow('db fora')
})
```

- [x] **Step 3: Rodar e confirmar que os testes novos falham**

Run: `npx vitest run lib/ingest/pipeline.test.ts`
Expected: FAIL nos testes novos (`merchantId` indefinido / porta não chamada); os antigos passam.

- [x] **Step 4: Implementar no loop de `novas` em `lib/ingest/pipeline.ts`** conforme spec §5.4: `normalizeMerchantKey(linha.descricao)`; `null` → `merchantId: null`; senão consulta um `Map<string, string>` local à chamada e só chama `portas.findOrCreateMerchant({ userId, merchantKey, nomeExibicao: linha.descricao })` na primeira vez. Sequencial, sem `try/catch`. Atualizar o doc comment da função para citar a resolução de merchant.

- [x] **Step 5: Rodar e confirmar que passa**

Run: `npx vitest run lib/ingest/pipeline.test.ts`
Expected: PASS, antigos e novos.

- [x] **Step 6: Ligar a porta em `route.ts` e gravar o campo em `createImportComLinhas`**

Em `route.ts`, importar `findOrCreateMerchant` de `@/lib/db/merchants` e adicioná-lo ao objeto `portas` (e ao comentário que lista o que o pipeline faz). Em `lib/db/imports.ts`, `merchantId: linha.merchantId ?? null` no `createMany`, ao lado de `installmentId`.

- [x] **Step 7: Teste de integração em `app/api/importacoes/upload/route.test.ts`**, no `describe` existente, no padrão dos testes de fatura que já estão lá:

```ts
it('linhas importadas saem gravadas com merchantId, e a mesma loja aponta para o mesmo merchant', async () => {
  // fatura com duas linhas: 'IFD*IFOOD' e 'PAG*IFOOD' (valores diferentes) + uma linha '***'
  // ...upload pelo POST como nos testes vizinhos...
  const [a, b, semChave] = /* transações do import, na ordem do arquivo */
  expect(a.merchantId).not.toBeNull()
  expect(b.merchantId).toBe(a.merchantId)
  expect(semChave.merchantId).toBeNull()
  const merchant = await prisma.merchant.findUniqueOrThrow({ where: { id: a.merchantId! } })
  expect(merchant).toMatchObject({ userId: userA, merchantKey: 'ifood' })
})
```

- [x] **Step 8: Rodar integração, typecheck e a suíte inteira**

Run: `npx vitest run app/api/importacoes/upload/route.test.ts && npm run typecheck && npm test`
Expected: tudo PASS.

- [x] **Step 9: Commit**

```bash
git add lib/ingest app/api/importacoes/upload lib/db/imports.ts
git commit -m "feat: pipeline resolve o Merchant de cada linha e a importação grava merchantId"
```

---

### Task 4: Exportação de dados inclui merchants

**Files:**
- Modify: `lib/db/userData.ts` (`exportUserData`)
- Modify: `lib/db/userData.test.ts`

**Interfaces:**
- Consumes: modelo `Merchant` (Task 2).
- Produces: `DadosExportados` ganha `merchants: { id; merchantKey; nomeExibicao; criadoEm }[]` e cada item de `transacoes` ganha `merchantId`.

- [x] **Step 1: Escrever os testes em `lib/db/userData.test.ts`**: no fixture do `beforeAll`, criar um `Merchant` para o usuário e ligá-lo a uma transação existente.

```ts
it('traz os merchants e o merchantId das transações', async () => {
  const dados = await exportUserData(userId)
  expect(dados.merchants).toEqual([
    expect.objectContaining({ merchantKey: 'ifood', nomeExibicao: 'IFD*IFOOD' }),
  ])
  expect(dados.transacoes.some((t) => t.merchantId === dados.merchants[0].id)).toBe(true)
})
```

E no teste existente `'devolve listas vazias para conta sem nada'`: `expect(dados.merchants).toEqual([])`. No teste `'não traz dado de outro usuário'`, garantir que o merchant do outro usuário não aparece.

- [x] **Step 2: Rodar e confirmar que falha**

Run: `npx vitest run lib/db/userData.test.ts`
Expected: FAIL — `dados.merchants` indefinido.

- [x] **Step 3: Implementar**: `merchantId: true` no `select` de `transaction.findMany`; nova consulta `prisma.merchant.findMany({ where: { userId }, orderBy: { criadoEm: 'asc' }, select: { id, merchantKey, nomeExibicao, criadoEm } })` no `Promise.all`; chave `merchants` no objeto devolvido.

- [x] **Step 4: Rodar, typecheck e suíte**

Run: `npx vitest run lib/db/userData.test.ts && npm run typecheck && npm test`
Expected: PASS. Se algum teste de Configurações compara as chaves da exportação, ajustá-lo para incluir `merchants`.

- [x] **Step 5: Commit**

```bash
git add lib/db/userData.ts lib/db/userData.test.ts
git commit -m "feat: exportação de dados inclui os merchants"
```

---

### Task 5: Verificação final

- [x] **Step 1: Suíte completa, typecheck, lint**

Run: `npm run typecheck && npm run lint && npm test`
Expected: tudo PASS.

- [x] **Step 2: E2E completo sem alterar nenhum spec**

Run: `npm run test:e2e`
Expected: 27 passed (mesmo número de antes da fase). `git diff main -- e2e/` vazio.

- [x] **Step 3: Marcar os checkboxes deste plano e commitar**

```bash
git add docs/superpowers/plans/2026-12-21-pipeline-fase1-merchant.md
git commit -m "docs: marca como concluídos os passos do plano da Fase 1"
```
