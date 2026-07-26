# Importação (Sub-projeto 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir importar extratos e faturas do Nubank em CSV, com categorização automática por regras, revisão do lote e confirmação atômica que ajusta o saldo da conta.

**Architecture:** Parsers puros em `lib/import/` (não importam React nem Prisma) transformam CSV em linhas estruturadas. Um Route Handler (`app/api/importacoes/upload/route.ts`) recebe o arquivo, chama o parser, deduplica contra o que já existe, aplica as regras e grava tudo numa transação de banco única. As transações nascem `PENDENTE_REVISAO` e ficam invisíveis na tela de Transações até serem confirmadas na tela de revisão. Server Actions cuidam de recategorizar, excluir linha, confirmar o lote e gerenciar as regras.

**Tech Stack:** Next.js (App Router), React 19, TypeScript strict, Prisma 7, Vitest + Testing Library, Playwright. Nada muda em relação aos sub-projetos anteriores.

## Global Constraints

- Valores monetários são inteiros em centavos (`Int`), nunca ponto flutuante. Toda aritmética passa por `lib/finance/money.ts`.
- `Transaction.valor` é sempre positivo. O sinal do CSV determina `tipo` (`RECEITA` ou `DESPESA`), nunca o valor gravado.
- Linhas importadas nunca viram `TRANSFERENCIA` — ver seção 5 da spec.
- `Transaction` pertence a uma `Account` OU a um `CreditCard`, nunca aos dois — garantido por `CHECK` no banco.
- `lib/import/` e `lib/finance/` não importam React nem Prisma. Funções puras sobre tipos de domínio.
- Componentes nunca chamam Prisma direto. Passam por `lib/db/`.
- TypeScript em modo `strict`. Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- Toda entidade de domínio tem `userId` com índice.
- Idioma da interface: português do Brasil.
- Nenhuma mudança de schema Prisma. `Import` e `CategoryRule` já existem.
- Contadores do `Import`: `totalLinhas` = linhas de dados do arquivo (sem cabeçalho); `totalImportadas` = linhas que viraram `Transaction`; `totalRevisao` = dessas, quantas ficaram sem categoria.

Spec completa em `docs/superpowers/specs/2026-07-26-importacao-design.md`.

---

## Estrutura de arquivos

```
lib/
  import/
    tipos.ts                 LinhaImportada, ResultadoParse (compartilhado pelos dois parsers)
    nubankExtrato.ts         parseNubankExtrato(csv)
    nubankExtrato.test.ts
    nubankFatura.ts          parseNubankFatura(csv)
    nubankFatura.test.ts
    categoryRules.ts         matchRule(descricao, regras)
    categoryRules.test.ts
    dedupe.ts                chaveDuplicata(), filtrarDuplicatas()
    dedupe.test.ts
  db/
    categoryRules.ts         listCategoryRules, createCategoryRule, toggleCategoryRule, deleteCategoryRule
    imports.ts               createImportComLinhas, getImportComLinhas, listImports,
                             deleteImportRow, confirmImport
    imports.test.ts
    transactions.ts          (modificar) listTransactions passa a filtrar status CONFIRMADA

app/api/importacoes/upload/
  route.ts                   Route Handler do upload

app/(app)/importacoes/
  page.tsx                   Server Component — upload + histórico
  UploadForm.tsx             Client Component — escolher destino e enviar
  UploadForm.test.tsx
  [id]/
    page.tsx                 Server Component — carrega o import
    RevisaoImportacao.tsx    Client Component — revisar, excluir, confirmar
    RevisaoImportacao.test.tsx
    actions.ts               recategorizarLinha, excluirLinha, confirmarImportacao
    actions.test.ts

app/(app)/transacoes/
  RegrasTab.tsx              Client Component — CRUD de regras
  RegrasTab.test.tsx
  regrasActions.ts           criarRegra, alternarRegraAtiva, excluirRegra
  regrasActions.test.ts
  CategoriasModal.tsx        (modificar) habilita a aba de regras

e2e/
  importacao.spec.ts
```

---

## Task 1: Tipos compartilhados e parser do extrato

**Files:**
- Create: `lib/import/tipos.ts`, `lib/import/nubankExtrato.ts`
- Test: `lib/import/nubankExtrato.test.ts`

**Interfaces:**
- Consumes: `parseMoney` de `lib/finance/money`
- Produces:
  - `type LinhaImportada = { data: Date; valor: number; descricao: string; tipo: 'RECEITA' | 'DESPESA' }`
  - `type ResultadoParse = { ok: true; linhas: LinhaImportada[]; malformadas: number } | { ok: false; erro: string }`
  - `parseNubankExtrato(csv: string): ResultadoParse`

- [ ] **Step 1: Criar `lib/import/tipos.ts`**

```ts
/**
 * Uma linha de CSV já validada e convertida para o domínio. `valor` é
 * sempre positivo em centavos — o sinal do arquivo virou `tipo`, conforme
 * a decisão 1 da Fundação (dinheiro é Int em centavos, sinal vem do tipo).
 */
export interface LinhaImportada {
  data: Date
  valor: number
  descricao: string
  tipo: 'RECEITA' | 'DESPESA'
}

/**
 * Resultado tipado em vez de exceção: cabeçalho desconhecido é caso
 * esperado (usuário sobe o arquivo errado), não erro de programação.
 * `malformadas` conta linhas individuais descartadas num arquivo que, no
 * geral, é válido — elas não derrubam a importação inteira.
 */
export type ResultadoParse =
  | { ok: true; linhas: LinhaImportada[]; malformadas: number }
  | { ok: false; erro: string }
```

- [ ] **Step 2: Escrever os testes que falham**

Criar `lib/import/nubankExtrato.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { parseNubankExtrato } from './nubankExtrato'

const CABECALHO = 'Data,Valor,Identificador,Descrição'

describe('parseNubankExtrato', () => {
  it('rejeita arquivo vazio', () => {
    const resultado = parseNubankExtrato('')
    expect(resultado).toEqual({ ok: false, erro: 'O arquivo está vazio.' })
  })

  it('rejeita cabeçalho desconhecido', () => {
    const resultado = parseNubankExtrato('foo,bar,baz\n1,2,3')
    expect(resultado.ok).toBe(false)
  })

  it('aceita arquivo só com cabeçalho, sem linhas', () => {
    const resultado = parseNubankExtrato(CABECALHO)
    expect(resultado).toEqual({ ok: true, linhas: [], malformadas: 0 })
  })

  it('lê valor negativo como despesa, com valor positivo em centavos', () => {
    const resultado = parseNubankExtrato(
      `${CABECALHO}\n2026-07-20,-34.50,abc-123,Supermercado`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(1)
    expect(resultado.linhas[0]).toEqual({
      data: new Date('2026-07-20'),
      valor: 3450,
      descricao: 'Supermercado',
      tipo: 'DESPESA',
    })
  })

  it('lê valor positivo como receita', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-07-01,5000.00,abc,Salário`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0].tipo).toBe('RECEITA')
    expect(resultado.linhas[0].valor).toBe(500_000)
  })

  it('conta linha malformada e mantém as válidas', () => {
    const resultado = parseNubankExtrato(
      `${CABECALHO}\n2026-07-20,-10.00,abc,Válida\nlinha quebrada\n2026-07-21,-20.00,def,Também válida`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(2)
    expect(resultado.malformadas).toBe(1)
  })

  it('descarta linha com data inválida', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-13-45,-10.00,abc,Data ruim`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(0)
    expect(resultado.malformadas).toBe(1)
  })

  it('descarta linha com valor não numérico', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-07-20,abc,xyz,Valor ruim`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.malformadas).toBe(1)
  })

  it('descarta linha de valor zero', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-07-20,0.00,abc,Zerada`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.malformadas).toBe(1)
  })

  it('preserva vírgula dentro de descrição entre aspas', () => {
    const resultado = parseNubankExtrato(
      `${CABECALHO}\n2026-07-20,-10.00,abc,"Loja, filial centro"`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0].descricao).toBe('Loja, filial centro')
  })

  it('ignora linhas em branco no fim do arquivo', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-07-20,-10.00,abc,Compra\n\n`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(1)
    expect(resultado.malformadas).toBe(0)
  })

  it('tolera CRLF (arquivo salvo no Windows)', () => {
    const resultado = parseNubankExtrato(
      `${CABECALHO}\r\n2026-07-20,-10.00,abc,Compra\r\n`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(1)
    expect(resultado.linhas[0].descricao).toBe('Compra')
  })
})
```

- [ ] **Step 3: Rodar os testes para confirmar que falham**

Run: `npm test -- nubankExtrato`
Expected: FAIL — "Failed to resolve import './nubankExtrato'"

- [ ] **Step 4: Implementar `lib/import/nubankExtrato.ts`**

```ts
import type { LinhaImportada, ResultadoParse } from './tipos'

const CABECALHO_ESPERADO = ['data', 'valor', 'identificador', 'descrição']

/**
 * Divide uma linha de CSV respeitando aspas — descrições do Nubank contêm
 * vírgula com frequência ("Loja, filial centro"), e um split simples
 * quebraria a linha em campos demais.
 */
export function dividirCamposCsv(linha: string): string[] {
  const campos: string[] = []
  let atual = ''
  let dentroDeAspas = false

  for (let i = 0; i < linha.length; i++) {
    const char = linha[i]
    if (char === '"') {
      // Aspas duplicadas dentro de campo entre aspas representam uma aspa literal.
      if (dentroDeAspas && linha[i + 1] === '"') {
        atual += '"'
        i++
      } else {
        dentroDeAspas = !dentroDeAspas
      }
    } else if (char === ',' && !dentroDeAspas) {
      campos.push(atual)
      atual = ''
    } else {
      atual += char
    }
  }
  campos.push(atual)

  return campos.map((c) => c.trim())
}

/**
 * Datas só-de-calendário são construídas em UTC ("YYYY-MM-DD" via
 * `Date.UTC`), o mesmo formato que lib/finance/transactions.ts espera nos
 * seus getters UTC. Usar `new Date(texto)` direto daria o mesmo resultado
 * aqui, mas validar campo a campo é o que permite rejeitar "2026-13-45",
 * que o construtor aceitaria como data deslocada.
 */
export function parseDataIso(texto: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto)
  if (!match) return null

  const ano = Number(match[1])
  const mes = Number(match[2])
  const dia = Number(match[3])
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null

  const data = new Date(Date.UTC(ano, mes - 1, dia))
  // Rejeita datas que "transbordam" (31 de fevereiro vira 3 de março).
  if (data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) return null

  return data
}

/**
 * O valor do extrato vem sempre com ponto decimal, independente da moeda da
 * conta — é formato de arquivo, não de exibição. Por isso o parse é direto
 * e não passa por `parseMoney`, que interpreta vírgula como decimal em BRL
 * e leria "1,50" como 1.50 quando o arquivo quis dizer mil e quinhentos.
 */
export function parseValorCsv(texto: string): number | null {
  if (!/^-?\d+(\.\d+)?$/.test(texto.trim())) return null

  const decimal = Number(texto.trim())
  if (!Number.isFinite(decimal)) return null

  return Math.round(decimal * 100)
}

export function separarLinhas(csv: string): string[] {
  return csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '')
}

export function parseNubankExtrato(csv: string): ResultadoParse {
  const linhas = separarLinhas(csv)
  if (linhas.length === 0) {
    return { ok: false, erro: 'O arquivo está vazio.' }
  }

  const cabecalho = dividirCamposCsv(linhas[0]).map((c) => c.toLowerCase())
  const confere = CABECALHO_ESPERADO.every((esperado, i) => cabecalho[i] === esperado)
  if (!confere) {
    return {
      ok: false,
      erro: 'Este arquivo não parece um extrato do Nubank. Esperado: Data, Valor, Identificador, Descrição.',
    }
  }

  const resultado: LinhaImportada[] = []
  let malformadas = 0

  for (const linha of linhas.slice(1)) {
    const campos = dividirCamposCsv(linha)
    if (campos.length < 4) {
      malformadas++
      continue
    }

    const data = parseDataIso(campos[0])
    const centavos = parseValorCsv(campos[1])
    const descricao = campos[3]

    // Valor zero é descartado: não move saldo e quase sempre é linha de
    // controle do banco, não transação de verdade.
    if (data === null || centavos === null || centavos === 0 || descricao === '') {
      malformadas++
      continue
    }

    resultado.push({
      data,
      valor: Math.abs(centavos),
      descricao,
      tipo: centavos < 0 ? 'DESPESA' : 'RECEITA',
    })
  }

  return { ok: true, linhas: resultado, malformadas }
}
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- nubankExtrato`
Expected: PASS — todos os testes passando.

- [ ] **Step 6: Commit**

```bash
git add lib/import/tipos.ts lib/import/nubankExtrato.ts lib/import/nubankExtrato.test.ts
git commit -m "feat: adiciona parser de extrato CSV do Nubank"
```

---

## Task 2: Parser da fatura de cartão

**Files:**
- Create: `lib/import/nubankFatura.ts`
- Test: `lib/import/nubankFatura.test.ts`

**Interfaces:**
- Consumes: `LinhaImportada`/`ResultadoParse` de `./tipos`; `dividirCamposCsv`, `parseDataIso`, `parseValorCsv`, `separarLinhas` de `./nubankExtrato`
- Produces: `parseNubankFatura(csv: string): ResultadoParse`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/import/nubankFatura.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { parseNubankFatura } from './nubankFatura'

const CABECALHO = 'date,title,amount'

describe('parseNubankFatura', () => {
  it('rejeita arquivo vazio', () => {
    const resultado = parseNubankFatura('')
    expect(resultado).toEqual({ ok: false, erro: 'O arquivo está vazio.' })
  })

  it('rejeita cabeçalho de extrato (arquivo trocado)', () => {
    const resultado = parseNubankFatura('Data,Valor,Identificador,Descrição\n2026-07-20,-1.00,a,b')
    expect(resultado.ok).toBe(false)
  })

  it('lê valor positivo como despesa (débito na fatura)', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\n2026-07-20,Padaria,34.50`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0]).toEqual({
      data: new Date('2026-07-20'),
      valor: 3450,
      descricao: 'Padaria',
      tipo: 'DESPESA',
    })
  })

  it('lê valor negativo como receita (estorno)', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\n2026-07-22,Estorno Padaria,-34.50`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0].tipo).toBe('RECEITA')
    expect(resultado.linhas[0].valor).toBe(3450)
  })

  it('conta linha malformada e mantém as válidas', () => {
    const resultado = parseNubankFatura(
      `${CABECALHO}\n2026-07-20,Válida,10.00\nquebrada\n2026-07-21,Também válida,20.00`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(2)
    expect(resultado.malformadas).toBe(1)
  })

  it('preserva vírgula dentro de título entre aspas', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\n2026-07-20,"Loja, centro",10.00`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0].descricao).toBe('Loja, centro')
  })

  it('descarta linha de valor zero', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\n2026-07-20,Zerada,0.00`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.malformadas).toBe(1)
  })

  it('tolera CRLF', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\r\n2026-07-20,Compra,10.00\r\n`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- nubankFatura`
Expected: FAIL — "Failed to resolve import './nubankFatura'"

- [ ] **Step 3: Implementar `lib/import/nubankFatura.ts`**

```ts
import type { LinhaImportada, ResultadoParse } from './tipos'
import {
  dividirCamposCsv,
  parseDataIso,
  parseValorCsv,
  separarLinhas,
} from './nubankExtrato'

const CABECALHO_ESPERADO = ['date', 'title', 'amount']

/**
 * A fatura inverte a convenção de sinal do extrato: aqui um valor positivo
 * é uma compra (despesa) e um negativo é estorno ou pagamento da fatura
 * (entrada). Por isso este parser existe separado, e não como parâmetro do
 * outro — a diferença é semântica, não só de nome de coluna.
 */
export function parseNubankFatura(csv: string): ResultadoParse {
  const linhas = separarLinhas(csv)
  if (linhas.length === 0) {
    return { ok: false, erro: 'O arquivo está vazio.' }
  }

  const cabecalho = dividirCamposCsv(linhas[0]).map((c) => c.toLowerCase())
  const confere = CABECALHO_ESPERADO.every((esperado, i) => cabecalho[i] === esperado)
  if (!confere) {
    return {
      ok: false,
      erro: 'Este arquivo não parece uma fatura do Nubank. Esperado: date, title, amount.',
    }
  }

  const resultado: LinhaImportada[] = []
  let malformadas = 0

  for (const linha of linhas.slice(1)) {
    const campos = dividirCamposCsv(linha)
    if (campos.length < 3) {
      malformadas++
      continue
    }

    const data = parseDataIso(campos[0])
    const descricao = campos[1]
    const centavos = parseValorCsv(campos[2])

    if (data === null || centavos === null || centavos === 0 || descricao === '') {
      malformadas++
      continue
    }

    resultado.push({
      data,
      valor: Math.abs(centavos),
      descricao,
      tipo: centavos > 0 ? 'DESPESA' : 'RECEITA',
    })
  }

  return { ok: true, linhas: resultado, malformadas }
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- nubankFatura`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/import/nubankFatura.ts lib/import/nubankFatura.test.ts
git commit -m "feat: adiciona parser de fatura CSV do Nubank"
```

---

## Task 3: Motor de regras de categorização

**Files:**
- Create: `lib/import/categoryRules.ts`
- Test: `lib/import/categoryRules.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `type RegraAplicavel = { padraoDescricao: string; categoryId: string; ativa: boolean }`
  - `matchRule(descricao: string, regras: RegraAplicavel[]): string | null`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/import/categoryRules.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { matchRule, type RegraAplicavel } from './categoryRules'

function regra(overrides: Partial<RegraAplicavel> = {}): RegraAplicavel {
  return {
    padraoDescricao: overrides.padraoDescricao ?? 'uber',
    categoryId: overrides.categoryId ?? 'cat-transporte',
    ativa: overrides.ativa ?? true,
  }
}

describe('matchRule', () => {
  it('retorna null quando não há regras', () => {
    expect(matchRule('Qualquer coisa', [])).toBeNull()
  })

  it('retorna null quando nenhuma regra casa', () => {
    expect(matchRule('Padaria', [regra()])).toBeNull()
  })

  it('casa por conter, não por igualdade exata', () => {
    expect(matchRule('UBER *TRIP 123', [regra()])).toBe('cat-transporte')
  })

  it('ignora diferença de maiúsculas nos dois lados', () => {
    expect(matchRule('uber trip', [regra({ padraoDescricao: 'UBER' })])).toBe('cat-transporte')
  })

  it('ignora regra inativa', () => {
    expect(matchRule('UBER TRIP', [regra({ ativa: false })])).toBeNull()
  })

  it('resolve conflito pelo padrão mais específico (mais longo)', () => {
    const resultado = matchRule('UBER EATS PEDIDO', [
      regra({ padraoDescricao: 'uber', categoryId: 'cat-transporte' }),
      regra({ padraoDescricao: 'uber eats', categoryId: 'cat-alimentacao' }),
    ])
    expect(resultado).toBe('cat-alimentacao')
  })

  it('a ordem das regras na lista não muda o vencedor', () => {
    const resultado = matchRule('UBER EATS PEDIDO', [
      regra({ padraoDescricao: 'uber eats', categoryId: 'cat-alimentacao' }),
      regra({ padraoDescricao: 'uber', categoryId: 'cat-transporte' }),
    ])
    expect(resultado).toBe('cat-alimentacao')
  })

  it('regra inativa não vence mesmo sendo mais específica', () => {
    const resultado = matchRule('UBER EATS', [
      regra({ padraoDescricao: 'uber', categoryId: 'cat-transporte' }),
      regra({ padraoDescricao: 'uber eats', categoryId: 'cat-alimentacao', ativa: false }),
    ])
    expect(resultado).toBe('cat-transporte')
  })

  it('ignora espaço em volta do padrão', () => {
    expect(matchRule('UBER TRIP', [regra({ padraoDescricao: '  uber  ' })])).toBe('cat-transporte')
  })

  it('ignora padrão vazio, que casaria com tudo', () => {
    expect(matchRule('Padaria', [regra({ padraoDescricao: '   ' })])).toBeNull()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- categoryRules`
Expected: FAIL — "Failed to resolve import './categoryRules'"

- [ ] **Step 3: Implementar `lib/import/categoryRules.ts`**

```ts
/**
 * Subconjunto de `CategoryRule` que o matching precisa. Tipo próprio em vez
 * do modelo do Prisma para manter lib/import/ livre de dependência de banco,
 * pela mesma razão que lib/finance/ não importa Prisma.
 */
export interface RegraAplicavel {
  padraoDescricao: string
  categoryId: string
  ativa: boolean
}

/**
 * Casa por "contém, sem diferenciar maiúsculas" — mesma semântica da busca
 * em `filterTransactions`, para o usuário não precisar aprender duas regras
 * de matching diferentes no mesmo app.
 *
 * Em conflito, o padrão mais longo vence: "uber eats" é mais específico que
 * "uber" e ganha. Isso evita ter que expor ordenação manual de regras na UI.
 * Empate de comprimento é resolvido pela ordem da lista, que vem ordenada
 * do banco — arbitrário, mas determinístico.
 */
export function matchRule(descricao: string, regras: RegraAplicavel[]): string | null {
  const alvo = descricao.toLowerCase()

  const candidatas = regras
    .filter((r) => r.ativa)
    .map((r) => ({ ...r, padrao: r.padraoDescricao.trim().toLowerCase() }))
    // Padrão vazio casaria com qualquer descrição — as Server Actions já
    // recusam criar uma regra assim, mas dados antigos ou uma chamada fora
    // da UI não podem virar "categoriza tudo".
    .filter((r) => r.padrao !== '' && alvo.includes(r.padrao))

  if (candidatas.length === 0) return null

  let vencedora = candidatas[0]
  for (const candidata of candidatas.slice(1)) {
    if (candidata.padrao.length > vencedora.padrao.length) {
      vencedora = candidata
    }
  }

  return vencedora.categoryId
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- categoryRules`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/import/categoryRules.ts lib/import/categoryRules.test.ts
git commit -m "feat: adiciona motor de regras de categorização automática"
```

---

## Task 4: Deduplicação

**Files:**
- Create: `lib/import/dedupe.ts`
- Test: `lib/import/dedupe.test.ts`

**Interfaces:**
- Consumes: `LinhaImportada` de `./tipos`
- Produces:
  - `type TransacaoExistente = { data: Date; valor: number; descricao: string }`
  - `chaveDuplicata(t: TransacaoExistente): string`
  - `filtrarDuplicatas(linhas: LinhaImportada[], existentes: TransacaoExistente[]): { novas: LinhaImportada[]; duplicadas: number }`
  - `intervaloDeDatas(linhas: LinhaImportada[]): { de: Date; ate: Date } | null`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/import/dedupe.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { chaveDuplicata, filtrarDuplicatas, intervaloDeDatas } from './dedupe'
import type { LinhaImportada } from './tipos'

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

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- dedupe`
Expected: FAIL — "Failed to resolve import './dedupe'"

- [ ] **Step 3: Implementar `lib/import/dedupe.ts`**

```ts
import type { LinhaImportada } from './tipos'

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
export function filtrarDuplicatas(
  linhas: LinhaImportada[],
  existentes: TransacaoExistente[],
): { novas: LinhaImportada[]; duplicadas: number } {
  const vistas = new Set(existentes.map(chaveDuplicata))
  const novas: LinhaImportada[] = []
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
export function intervaloDeDatas(linhas: LinhaImportada[]): { de: Date; ate: Date } | null {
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

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- dedupe`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/import/dedupe.ts lib/import/dedupe.test.ts
git commit -m "feat: adiciona deduplicação de linhas importadas"
```

---

## Task 5: Consultas de regras em `lib/db/`

**Files:**
- Create: `lib/db/categoryRules.ts`

**Interfaces:**
- Consumes: `prisma` de `./client`
- Produces:
  - `type RegraComCategoria` (inclui `category`)
  - `listCategoryRules(userId: string): Promise<RegraComCategoria[]>`
  - `createCategoryRule(userId: string, padraoDescricao: string, categoryId: string): Promise<boolean>`
  - `toggleCategoryRule(id: string, userId: string, ativa: boolean): Promise<boolean>`
  - `deleteCategoryRule(id: string, userId: string): Promise<boolean>`

- [ ] **Step 1: Criar `lib/db/categoryRules.ts`**

```ts
import type { Prisma } from '@prisma/client'
import { prisma } from './client'

const INCLUDE = { category: true } satisfies Prisma.CategoryRuleInclude

export type RegraComCategoria = Prisma.CategoryRuleGetPayload<{ include: typeof INCLUDE }>

/**
 * Ordena por padrão para a lista ficar estável entre renders. O desempate do
 * matching por especificidade não depende desta ordem (ver matchRule).
 */
export function listCategoryRules(userId: string): Promise<RegraComCategoria[]> {
  return prisma.categoryRule.findMany({
    where: { userId },
    include: INCLUDE,
    orderBy: { padraoDescricao: 'asc' },
  })
}

/**
 * Retorna false quando a categoria não pertence ao usuário — mesma checagem
 * de posse de `createTransaction`: sem ela, uma chamada direta à Server
 * Action poderia pendurar uma regra numa categoria de outro usuário e expor
 * o nome e a cor dela na listagem de regras.
 */
export async function createCategoryRule(
  userId: string,
  padraoDescricao: string,
  categoryId: string,
): Promise<boolean> {
  const categoria = await prisma.category.count({ where: { id: categoryId, userId } })
  if (categoria === 0) return false

  await prisma.categoryRule.create({
    data: { userId, padraoDescricao, categoryId },
  })
  return true
}

/**
 * `updateMany`/`deleteMany` com `userId` no where, não `update`/`delete` por
 * `id` sozinho — impede que um usuário mexa na regra de outro por adivinhar
 * o id. Mesmo padrão de `recategorize`.
 */
export async function toggleCategoryRule(
  id: string,
  userId: string,
  ativa: boolean,
): Promise<boolean> {
  const resultado = await prisma.categoryRule.updateMany({
    where: { id, userId },
    data: { ativa },
  })
  return resultado.count > 0
}

export async function deleteCategoryRule(id: string, userId: string): Promise<boolean> {
  const resultado = await prisma.categoryRule.deleteMany({ where: { id, userId } })
  return resultado.count > 0
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add lib/db/categoryRules.ts
git commit -m "feat: adiciona consultas de regras de categorização"
```

---

## Task 6: Consultas de importação em `lib/db/`

**Files:**
- Create: `lib/db/imports.ts`
- Modify: `lib/db/transactions.ts` (o `listTransactions` passa a filtrar `CONFIRMADA`)
- Test: `lib/db/imports.test.ts`

**Interfaces:**
- Consumes: `prisma` de `./client`; `LinhaImportada` de `@/lib/import/tipos`
- Produces:
  - `type ImportComLinhas` (inclui `transactions` com `category`)
  - `type DestinoImportacao = { accountId: string; creditCardId?: undefined } | { accountId?: undefined; creditCardId: string }`
  - `type LinhaParaGravar = LinhaImportada & { categoryId: string | null }`
  - `createImportComLinhas(input): Promise<string>` — devolve o id do `Import`
  - `getImportComLinhas(id: string, userId: string): Promise<ImportComLinhas | null>`
  - `listImports(userId: string): Promise<Import[]>`
  - `buscarExistentesNoPeriodo(userId, destino, de, ate): Promise<{ data: Date; valor: number; descricao: string }[]>`
  - `deleteImportRow(transactionId: string, userId: string): Promise<boolean>`
  - `confirmImport(importId: string, userId: string): Promise<boolean>`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/db/imports.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import {
  createImportComLinhas,
  getImportComLinhas,
  buscarExistentesNoPeriodo,
  deleteImportRow,
  confirmImport,
} from './imports'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/transactions.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/imports (integração)', () => {
  let userA: string
  let userB: string
  let contaA: string
  let categoriaA: string

  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `imp-a-${Date.now()}@exemplo.com` } })
    const b = await prisma.user.create({ data: { email: `imp-b-${Date.now()}@exemplo.com` } })
    userA = a.id
    userB = b.id

    const conta = await prisma.account.create({
      data: { userId: userA, nome: 'Conta', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 100_000 },
    })
    contaA = conta.id

    const cat = await prisma.category.create({
      data: { userId: userA, nome: 'Alimentação', icone: '🍽️', cor: '#000', tipo: 'DESPESA' },
    })
    categoriaA = cat.id
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('cria o import com as linhas pendentes de revisão', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'extrato.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 2,
      linhas: [
        { data: new Date('2026-07-20'), valor: 1000, descricao: 'A', tipo: 'DESPESA', categoryId: categoriaA },
        { data: new Date('2026-07-21'), valor: 2000, descricao: 'B', tipo: 'DESPESA', categoryId: null },
      ],
    })

    const registro = await getImportComLinhas(importId, userA)
    expect(registro).not.toBeNull()
    expect(registro!.status).toBe('AGUARDANDO_REVISAO')
    expect(registro!.totalImportadas).toBe(2)
    // totalRevisao conta as linhas que nenhuma regra categorizou.
    expect(registro!.totalRevisao).toBe(1)
    expect(registro!.transactions).toHaveLength(2)
    expect(registro!.transactions.every((t) => t.status === 'PENDENTE_REVISAO')).toBe(true)
    expect(registro!.transactions.every((t) => t.origem === 'IMPORTADA')).toBe(true)
  })

  it('nasce concluído quando não sobrou nenhuma linha (tudo era duplicata)', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'so-duplicatas.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 3,
      linhas: [],
    })

    const registro = await getImportComLinhas(importId, userA)
    expect(registro!.status).toBe('CONCLUIDA')
    expect(registro!.totalImportadas).toBe(0)
    expect(registro!.transactions).toHaveLength(0)
  })

  it('não devolve import de outro usuário', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'x.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-07-20'), valor: 500, descricao: 'X', tipo: 'DESPESA', categoryId: null },
      ],
    })

    expect(await getImportComLinhas(importId, userB)).toBeNull()
  })

  it('não altera saldo da conta ao criar o import', async () => {
    const antes = await prisma.account.findUniqueOrThrow({ where: { id: contaA } })

    await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'y.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-07-22'), valor: 5000, descricao: 'Y', tipo: 'DESPESA', categoryId: null },
      ],
    })

    const depois = await prisma.account.findUniqueOrThrow({ where: { id: contaA } })
    expect(depois.saldoAtual).toBe(antes.saldoAtual)
  })

  it('buscarExistentesNoPeriodo só devolve transações da conta no intervalo', async () => {
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-08-10'),
        valor: 777,
        descricao: 'Dentro',
        tipo: 'DESPESA',
        accountId: contaA,
      },
    })
    await prisma.transaction.create({
      data: {
        userId: userA,
        data: new Date('2026-09-10'),
        valor: 888,
        descricao: 'Fora',
        tipo: 'DESPESA',
        accountId: contaA,
      },
    })

    const encontradas = await buscarExistentesNoPeriodo(
      userA,
      { accountId: contaA },
      new Date('2026-08-01'),
      new Date('2026-08-31'),
    )

    expect(encontradas.map((t) => t.descricao)).toContain('Dentro')
    expect(encontradas.map((t) => t.descricao)).not.toContain('Fora')
  })

  it('deleteImportRow remove a linha sem tocar no saldo', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'z.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-07-23'), valor: 4000, descricao: 'Z', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const registro = await getImportComLinhas(importId, userA)
    const saldoAntes = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual

    expect(await deleteImportRow(registro!.transactions[0].id, userA)).toBe(true)

    const depois = await getImportComLinhas(importId, userA)
    expect(depois!.transactions).toHaveLength(0)
    const saldoDepois = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual
    expect(saldoDepois).toBe(saldoAntes)
  })

  it('deleteImportRow não remove linha de outro usuário', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'w.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-07-24'), valor: 100, descricao: 'W', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const registro = await getImportComLinhas(importId, userA)

    expect(await deleteImportRow(registro!.transactions[0].id, userB)).toBe(false)
  })

  it('confirmImport confirma as linhas e ajusta o saldo pelo líquido', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'confirma.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 2,
      linhas: [
        { data: new Date('2026-10-01'), valor: 10_000, descricao: 'Entrada', tipo: 'RECEITA', categoryId: null },
        { data: new Date('2026-10-02'), valor: 4_000, descricao: 'Saída', tipo: 'DESPESA', categoryId: null },
      ],
    })
    const saldoAntes = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual

    expect(await confirmImport(importId, userA)).toBe(true)

    const registro = await getImportComLinhas(importId, userA)
    expect(registro!.status).toBe('CONCLUIDA')
    expect(registro!.transactions.every((t) => t.status === 'CONFIRMADA')).toBe(true)

    const saldoDepois = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual
    expect(saldoDepois).toBe(saldoAntes + 10_000 - 4_000)
  })

  it('confirmImport recusa import já concluído', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'duas-vezes.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-10-05'), valor: 1_000, descricao: 'Uma vez', tipo: 'DESPESA', categoryId: null },
      ],
    })
    expect(await confirmImport(importId, userA)).toBe(true)

    const saldoDepoisDaPrimeira = (
      await prisma.account.findUniqueOrThrow({ where: { id: contaA } })
    ).saldoAtual

    expect(await confirmImport(importId, userA)).toBe(false)

    const saldoFinal = (await prisma.account.findUniqueOrThrow({ where: { id: contaA } })).saldoAtual
    expect(saldoFinal).toBe(saldoDepoisDaPrimeira)
  })

  it('confirmImport recusa import de outro usuário', async () => {
    const importId = await createImportComLinhas({
      userId: userA,
      nomeArquivo: 'alheio.csv',
      formato: 'csv',
      destino: { accountId: contaA },
      totalLinhas: 1,
      linhas: [
        { data: new Date('2026-10-06'), valor: 1_000, descricao: 'Alheio', tipo: 'DESPESA', categoryId: null },
      ],
    })

    expect(await confirmImport(importId, userB)).toBe(false)
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Pré-requisito: banco de teste rodando (`docker compose up -d`).

Run: `npm test -- db/imports`
Expected: FAIL — "Failed to resolve import './imports'"

- [ ] **Step 3: Implementar `lib/db/imports.ts`**

```ts
import type { Import, Prisma } from '@prisma/client'
import type { LinhaImportada } from '@/lib/import/tipos'
import { prisma } from './client'

const INCLUDE = {
  transactions: {
    include: { category: true },
    orderBy: { data: 'desc' },
  },
} satisfies Prisma.ImportInclude

export type ImportComLinhas = Prisma.ImportGetPayload<{ include: typeof INCLUDE }>

/**
 * Modela o XOR conta/cartão no nível de tipo: só é possível construir um
 * destino com um dos dois, o que evita depender só da CHECK do banco.
 */
export type DestinoImportacao =
  | { accountId: string; creditCardId?: undefined }
  | { accountId?: undefined; creditCardId: string }

export type LinhaParaGravar = LinhaImportada & { categoryId: string | null }

interface CriarImportInput {
  userId: string
  nomeArquivo: string
  formato: string
  destino: DestinoImportacao
  totalLinhas: number
  linhas: LinhaParaGravar[]
}

/**
 * Cria o `Import` e suas `Transaction` numa transação de banco única — a
 * regra de atomicidade da Fundação (seção 7): ou o lote inteiro entra, ou
 * nada entra, para nunca sobrar linha órfã apontando pra um import que
 * falhou no meio.
 *
 * As linhas nascem PENDENTE_REVISAO e **não** ajustam `saldoAtual`. O saldo
 * só se move em `confirmImport`, depois de o usuário revisar.
 */
export async function createImportComLinhas(input: CriarImportInput): Promise<string> {
  const semCategoria = input.linhas.filter((l) => l.categoryId === null).length

  const registro = await prisma.$transaction(async (tx) => {
    const criado = await tx.import.create({
      data: {
        userId: input.userId,
        nomeArquivo: input.nomeArquivo,
        formato: input.formato,
        // Um arquivo cujas linhas eram todas duplicatas não tem o que
        // revisar. Nascer AGUARDANDO_REVISAO deixaria o registro preso nesse
        // status para sempre, já que a tela esconde o botão de confirmar
        // quando não há linhas.
        status: input.linhas.length === 0 ? 'CONCLUIDA' : 'AGUARDANDO_REVISAO',
        totalLinhas: input.totalLinhas,
        totalImportadas: input.linhas.length,
        totalRevisao: semCategoria,
      },
    })

    if (input.linhas.length > 0) {
      await tx.transaction.createMany({
        data: input.linhas.map((linha) => ({
          userId: input.userId,
          data: linha.data,
          valor: linha.valor,
          descricao: linha.descricao,
          tipo: linha.tipo,
          status: 'PENDENTE_REVISAO' as const,
          origem: 'IMPORTADA' as const,
          categoryId: linha.categoryId,
          accountId: input.destino.accountId ?? null,
          creditCardId: input.destino.creditCardId ?? null,
          importId: criado.id,
        })),
      })
    }

    return criado
  })

  return registro.id
}

export function getImportComLinhas(id: string, userId: string): Promise<ImportComLinhas | null> {
  return prisma.import.findFirst({
    where: { id, userId },
    include: INCLUDE,
  })
}

export function listImports(userId: string): Promise<Import[]> {
  return prisma.import.findMany({
    where: { userId },
    orderBy: { criadoEm: 'desc' },
  })
}

/**
 * Carrega só o necessário para a comparação de duplicata, limitado ao
 * período do arquivo — carregar a conta inteira seria desperdício num
 * histórico longo.
 */
export function buscarExistentesNoPeriodo(
  userId: string,
  destino: DestinoImportacao,
  de: Date,
  ate: Date,
): Promise<{ data: Date; valor: number; descricao: string }[]> {
  return prisma.transaction.findMany({
    where: {
      userId,
      accountId: destino.accountId ?? undefined,
      creditCardId: destino.creditCardId ?? undefined,
      data: { gte: de, lte: ate },
    },
    select: { data: true, valor: true, descricao: true },
  })
}

/**
 * Delete simples: a linha ainda está PENDENTE_REVISAO, então nunca entrou
 * no `saldoAtual` e não há nada a estornar. O filtro por status impede que
 * esta função vire uma porta lateral para apagar transação já confirmada.
 */
export async function deleteImportRow(transactionId: string, userId: string): Promise<boolean> {
  const resultado = await prisma.transaction.deleteMany({
    where: { id: transactionId, userId, status: 'PENDENTE_REVISAO' },
  })
  return resultado.count > 0
}

/**
 * Confirma o lote inteiro numa transação de banco única: as linhas viram
 * CONFIRMADA, o saldo da conta é ajustado pelo líquido (receitas menos
 * despesas) e o import vira CONCLUIDA.
 *
 * O `updateMany` com `status: AGUARDANDO_REVISAO` no where é o que torna a
 * operação idempotente — confirmar duas vezes só ajusta o saldo uma, porque
 * a segunda chamada não encontra o import naquele status.
 *
 * Cartão não tem saldo (fatura é conceito do Sub-projeto 4), então uma
 * importação de fatura só muda status.
 */
export async function confirmImport(importId: string, userId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const marcado = await tx.import.updateMany({
      where: { id: importId, userId, status: 'AGUARDANDO_REVISAO' },
      data: { status: 'CONCLUIDA' },
    })
    if (marcado.count === 0) return false

    const linhas = await tx.transaction.findMany({
      where: { importId, userId, status: 'PENDENTE_REVISAO' },
      select: { valor: true, tipo: true, accountId: true },
    })

    await tx.transaction.updateMany({
      where: { importId, userId, status: 'PENDENTE_REVISAO' },
      data: { status: 'CONFIRMADA' },
    })

    const porConta = new Map<string, number>()
    for (const linha of linhas) {
      if (!linha.accountId) continue
      const delta = linha.tipo === 'RECEITA' ? linha.valor : -linha.valor
      porConta.set(linha.accountId, (porConta.get(linha.accountId) ?? 0) + delta)
    }

    for (const [accountId, delta] of porConta) {
      if (delta === 0) continue
      await tx.account.update({
        where: { id: accountId },
        data: { saldoAtual: { increment: delta } },
      })
    }

    return true
  })
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- db/imports`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Esconder linhas pendentes da tela de Transações**

Modificar `listTransactions` em `lib/db/transactions.ts`, trocando o `where`:

```ts
export function listTransactions(userId: string): Promise<TransacaoComRelacoes[]> {
  return prisma.transaction.findMany({
    // Só CONFIRMADA: linhas importadas ficam PENDENTE_REVISAO até o usuário
    // confirmar o lote na tela de Importações, e até lá não devem aparecer
    // aqui nem entrar nos totais (ver spec da Importação, seção 6).
    where: { userId, status: 'CONFIRMADA' },
    include: INCLUDE,
    orderBy: { data: 'desc' },
  })
}
```

- [ ] **Step 6: Rodar a suíte inteira**

Run: `npm test && npm run typecheck`
Expected: PASS — nada quebrado nos testes já existentes (transações criadas manualmente nascem `CONFIRMADA`, então continuam aparecendo).

- [ ] **Step 7: Commit**

```bash
git add lib/db/imports.ts lib/db/imports.test.ts lib/db/transactions.ts
git commit -m "feat: adiciona persistência de importações e esconde linhas pendentes de Transações"
```

---

## Task 7: Route Handler do upload

**Files:**
- Create: `app/api/importacoes/upload/route.ts`

**Interfaces:**
- Consumes: `auth` de `@/lib/auth`; `parseNubankExtrato`, `parseNubankFatura`, `matchRule`, `filtrarDuplicatas`, `intervaloDeDatas` de `@/lib/import/*`; `createImportComLinhas`, `buscarExistentesNoPeriodo` de `@/lib/db/imports`; `listCategoryRules` de `@/lib/db/categoryRules`; `prisma` de `@/lib/db/client`
- Produces: `POST` em `/api/importacoes/upload`, respondendo `{ ok: true, importId, resumo }` ou `{ ok: false, error }`

- [ ] **Step 1: Implementar `app/api/importacoes/upload/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/db/client'
import { parseNubankExtrato } from '@/lib/import/nubankExtrato'
import { parseNubankFatura } from '@/lib/import/nubankFatura'
import { matchRule } from '@/lib/import/categoryRules'
import { filtrarDuplicatas, intervaloDeDatas } from '@/lib/import/dedupe'
import { listCategoryRules } from '@/lib/db/categoryRules'
import {
  buscarExistentesNoPeriodo,
  createImportComLinhas,
  type DestinoImportacao,
} from '@/lib/db/imports'

const TAMANHO_MAXIMO = 5 * 1024 * 1024

const schemaCampos = z.object({
  tipoImportacao: z.enum(['extrato', 'fatura']),
  destinoId: z.string().min(1),
})

/**
 * Upload é Route Handler e não Server Action porque `multipart/form-data`
 * com arquivo é exatamente o caso que a Fundação (seção 6) reservou para
 * endpoint HTTP de verdade.
 *
 * Todo o trabalho acontece de forma síncrona nesta requisição: extratos
 * pessoais têm centenas de linhas, e uma fila só adicionaria infraestrutura
 * sem resolver um problema real (ver spec, seção 4).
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

  const intervalo = intervaloDeDatas(resultado.linhas)
  const existentes = intervalo
    ? await buscarExistentesNoPeriodo(userId, destino, intervalo.de, intervalo.ate)
    : []
  const { novas, duplicadas } = filtrarDuplicatas(resultado.linhas, existentes)

  const regras = await listCategoryRules(userId)
  const linhas = novas.map((linha) => ({
    ...linha,
    categoryId: matchRule(linha.descricao, regras),
  }))

  try {
    const importId = await createImportComLinhas({
      userId,
      nomeArquivo: arquivo.name,
      formato: 'csv',
      destino,
      totalLinhas: resultado.linhas.length + resultado.malformadas,
      linhas,
    })

    return NextResponse.json({
      ok: true,
      importId,
      resumo: {
        importadas: linhas.length,
        duplicadas,
        malformadas: resultado.malformadas,
      },
    })
  } catch (erro) {
    // A gravação é atômica, então uma falha aqui não deixa linha órfã. O
    // Import registra a falha só quando já existe; se a própria criação
    // falhou, não há o que registrar.
    console.error('Falha ao gravar importação', erro)
    return NextResponse.json(
      { ok: false, error: 'Não foi possível gravar a importação.' },
      { status: 500 },
    )
  }
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add app/api/importacoes/upload/route.ts
git commit -m "feat: adiciona endpoint de upload de CSV de importação"
```

---

## Task 8: Tela de Importações — upload e histórico

**Files:**
- Create: `app/(app)/importacoes/UploadForm.tsx`
- Test: `app/(app)/importacoes/UploadForm.test.tsx`
- Modify: `app/(app)/importacoes/page.tsx`

**Interfaces:**
- Consumes: `ContaComCartoes` de `@/lib/db/accounts`; `Import` de `@prisma/client`; `cn` de `@/lib/utils/cn`
- Produces: `<UploadForm contas={ContaComCartoes[]} />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/importacoes/UploadForm.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { UploadForm } from './UploadForm'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))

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

const cartao = {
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
}

function arquivoCsv() {
  return new File(['Data,Valor,Identificador,Descrição'], 'extrato.csv', { type: 'text/csv' })
}

describe('UploadForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', vi.fn())
  })

  it('lista as contas do usuário como destino de extrato', () => {
    render(<UploadForm contas={[conta()]} />)
    expect(screen.getByRole('button', { name: 'Conta corrente' })).toBeInTheDocument()
  })

  it('ao escolher fatura, lista os cartões em vez das contas', () => {
    render(<UploadForm contas={[conta({ creditCards: [cartao] })]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Fatura de cartão' }))

    expect(screen.getByRole('button', { name: 'Cartão Nubank' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conta corrente' })).not.toBeInTheDocument()
  })

  it('mantém o envio desabilitado enquanto não há destino e arquivo', () => {
    render(<UploadForm contas={[conta()]} />)
    expect(screen.getByRole('button', { name: 'Importar' })).toBeDisabled()
  })

  it('envia o arquivo e redireciona para a revisão', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, importId: 'imp-1', resumo: { importadas: 2, duplicadas: 0, malformadas: 0 } }),
    } as Response)

    render(<UploadForm contas={[conta()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.change(screen.getByLabelText('Arquivo CSV'), {
      target: { files: [arquivoCsv()] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Importar' }))

    await waitFor(() => expect(push).toHaveBeenCalledWith('/importacoes/imp-1'))
  })

  it('mostra o erro devolvido pelo servidor sem redirecionar', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, error: 'Este arquivo não parece um extrato do Nubank.' }),
    } as Response)

    render(<UploadForm contas={[conta()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Conta corrente' }))
    fireEvent.change(screen.getByLabelText('Arquivo CSV'), {
      target: { files: [arquivoCsv()] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Importar' }))

    await waitFor(() =>
      expect(screen.getByText('Este arquivo não parece um extrato do Nubank.')).toBeInTheDocument(),
    )
    expect(push).not.toHaveBeenCalled()
  })

  it('avisa quando o usuário escolhe fatura sem ter cartão cadastrado', () => {
    render(<UploadForm contas={[conta()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Fatura de cartão' }))

    expect(screen.getByText('Nenhum cartão cadastrado.')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- UploadForm`
Expected: FAIL — "Failed to resolve import './UploadForm'"

- [ ] **Step 3: Implementar `app/(app)/importacoes/UploadForm.tsx`**

```tsx
'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils/cn'
import type { ContaComCartoes } from '@/lib/db/accounts'

type TipoImportacao = 'extrato' | 'fatura'

const CHIP_BASE =
  'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] cursor-pointer transition-colors'
const CHIP_INATIVO = 'bg-field text-ink-soft hover:bg-tab-idle'
const CHIP_ATIVO = 'bg-accent text-white font-semibold'

export function UploadForm({ contas }: { contas: ContaComCartoes[] }) {
  const router = useRouter()
  const inputArquivo = useRef<HTMLInputElement>(null)
  const [tipo, setTipo] = useState<TipoImportacao>('extrato')
  const [destinoId, setDestinoId] = useState<string | null>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const cartoes = useMemo(() => contas.flatMap((c) => c.creditCards), [contas])
  const destinos = tipo === 'extrato' ? contas : cartoes

  function trocarTipo(novo: TipoImportacao) {
    setTipo(novo)
    // O destino escolhido pertence à lista antiga — mantê-lo enviaria um id
    // de conta como se fosse de cartão.
    setDestinoId(null)
    setErro(null)
  }

  async function enviar() {
    if (!destinoId || !arquivo) return

    setEnviando(true)
    setErro(null)

    const dados = new FormData()
    dados.set('arquivo', arquivo)
    dados.set('tipoImportacao', tipo)
    dados.set('destinoId', destinoId)

    try {
      const resposta = await fetch('/api/importacoes/upload', { method: 'POST', body: dados })
      const corpo = await resposta.json()

      if (!corpo.ok) {
        setErro(corpo.error)
        return
      }

      router.push(`/importacoes/${corpo.importId}`)
    } catch {
      setErro('Não foi possível enviar o arquivo. Tente de novo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5.5 shadow-card">
      <div className="flex flex-col gap-2">
        <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
          O que você vai importar
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => trocarTipo('extrato')}
            className={cn(CHIP_BASE, tipo === 'extrato' ? CHIP_ATIVO : CHIP_INATIVO)}
          >
            Extrato de conta
          </button>
          <button
            type="button"
            onClick={() => trocarTipo('fatura')}
            className={cn(CHIP_BASE, tipo === 'fatura' ? CHIP_ATIVO : CHIP_INATIVO)}
          >
            Fatura de cartão
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
          {tipo === 'extrato' ? 'Conta' : 'Cartão'}
        </div>
        {destinos.length === 0 ? (
          <p className="text-[13px] text-ink-soft">
            {tipo === 'extrato' ? 'Nenhuma conta cadastrada.' : 'Nenhum cartão cadastrado.'}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {destinos.map((destino) => (
              <button
                key={destino.id}
                type="button"
                onClick={() => setDestinoId(destino.id)}
                className={cn(CHIP_BASE, destinoId === destino.id ? CHIP_ATIVO : CHIP_INATIVO)}
              >
                {destino.nome}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="arquivo-importacao"
          className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase"
        >
          Arquivo CSV
        </label>
        <input
          id="arquivo-importacao"
          ref={inputArquivo}
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            setArquivo(e.target.files?.[0] ?? null)
            setErro(null)
          }}
          className="text-[13px] text-ink file:mr-3 file:cursor-pointer file:rounded-control file:border file:border-line file:bg-field file:px-3 file:py-1.5 file:text-[12.5px] file:font-semibold file:text-ink"
        />
      </div>

      {erro && <div className="text-[12.5px] text-danger">{erro}</div>}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={enviar}
          disabled={enviando || !destinoId || !arquivo}
          className="cursor-pointer rounded-control bg-accent px-4.5 py-2.5 text-[13.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {enviando ? 'Importando...' : 'Importar'}
        </button>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- UploadForm`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Reescrever `app/(app)/importacoes/page.tsx`**

```tsx
import Link from 'next/link'
import { auth } from '@/lib/auth'
import { listAccounts } from '@/lib/db/accounts'
import { listImports } from '@/lib/db/imports'
import { Card, CardEyebrow } from '@/components/ui/Card'
import { UploadForm } from './UploadForm'

const ROTULO_STATUS: Record<string, string> = {
  PROCESSANDO: 'Processando',
  AGUARDANDO_REVISAO: 'Aguardando revisão',
  CONCLUIDA: 'Concluída',
  FALHOU: 'Falhou',
}

export default async function ImportacoesPage() {
  const userId = (await auth())!.user!.id!

  const [contas, importacoes] = await Promise.all([listAccounts(userId), listImports(userId)])

  return (
    <div className="flex flex-col gap-7">
      <header>
        <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">Importações</h1>
        <p className="mt-0.5 text-sm text-ink-soft">
          Traga o extrato ou a fatura do seu banco em CSV
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Nova importação</CardEyebrow>
        <UploadForm contas={contas} />
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Histórico</CardEyebrow>
        <Card className="p-6">
          {importacoes.length === 0 ? (
            <p className="text-sm text-ink-soft">Nenhuma importação ainda.</p>
          ) : (
            <div className="flex flex-col">
              {importacoes.map((importacao) => (
                <Link
                  key={importacao.id}
                  href={`/importacoes/${importacao.id}`}
                  className="flex items-center gap-3.5 border-b border-line py-3 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-ink">
                      {importacao.nomeArquivo}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-ink-soft">
                      {ROTULO_STATUS[importacao.status] ?? importacao.status} ·{' '}
                      {importacao.totalImportadas} de {importacao.totalLinhas} linhas
                    </div>
                  </div>
                  {importacao.totalRevisao > 0 && (
                    <div className="text-[12px] text-ink-soft">
                      {importacao.totalRevisao} sem categoria
                    </div>
                  )}
                </Link>
              ))}
            </div>
          )}
        </Card>
      </section>
    </div>
  )
}
```

- [ ] **Step 6: Verificar tipos e rodar a suíte**

Run: `npm run typecheck && npm test`
Expected: sem erros, todos os testes passando.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)/importacoes/UploadForm.tsx" "app/(app)/importacoes/UploadForm.test.tsx" "app/(app)/importacoes/page.tsx"
git commit -m "feat: adiciona tela de importações com upload e histórico"
```

---

## Task 9: Server Actions da revisão

**Files:**
- Create: `app/(app)/importacoes/[id]/actions.ts`
- Test: `app/(app)/importacoes/[id]/actions.test.ts`

**Interfaces:**
- Consumes: `auth` de `@/lib/auth`; `recategorize` de `@/lib/db/transactions`; `deleteImportRow`, `confirmImport` de `@/lib/db/imports`
- Produces:
  - `type Resultado = { ok: true } | { ok: false; error: string }`
  - `recategorizarLinha(transactionId: string, categoryId: string): Promise<Resultado>`
  - `excluirLinha(transactionId: string): Promise<Resultado>`
  - `confirmarImportacao(importId: string): Promise<Resultado>`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/importacoes/[id]/actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/transactions', () => ({ recategorize: vi.fn() }))
vi.mock('@/lib/db/imports', () => ({ deleteImportRow: vi.fn(), confirmImport: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { recategorize } from '@/lib/db/transactions'
import { deleteImportRow, confirmImport } from '@/lib/db/imports'
import { auth } from '@/lib/auth'
import { recategorizarLinha, excluirLinha, confirmarImportacao } from './actions'

describe('actions da revisão de importação', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('recategorizarLinha recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    expect(await recategorizarLinha('tx-1', 'cat-1')).toEqual({
      ok: false,
      error: 'Sessão expirada.',
    })
    expect(recategorize).not.toHaveBeenCalled()
  })

  it('recategorizarLinha usa o userId da sessão', async () => {
    vi.mocked(recategorize).mockResolvedValue(true)

    expect(await recategorizarLinha('tx-1', 'cat-1')).toEqual({ ok: true })
    expect(recategorize).toHaveBeenCalledWith('tx-1', 'u1', 'cat-1')
  })

  it('recategorizarLinha devolve erro quando o banco recusa', async () => {
    vi.mocked(recategorize).mockResolvedValue(false)

    expect(await recategorizarLinha('tx-1', 'cat-1')).toEqual({
      ok: false,
      error: 'Não foi possível recategorizar.',
    })
  })

  it('excluirLinha recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    expect(await excluirLinha('tx-1')).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(deleteImportRow).not.toHaveBeenCalled()
  })

  it('excluirLinha devolve erro quando a linha não é do usuário', async () => {
    vi.mocked(deleteImportRow).mockResolvedValue(false)

    expect(await excluirLinha('tx-1')).toEqual({
      ok: false,
      error: 'Não foi possível excluir a linha.',
    })
  })

  it('excluirLinha usa o userId da sessão', async () => {
    vi.mocked(deleteImportRow).mockResolvedValue(true)

    expect(await excluirLinha('tx-1')).toEqual({ ok: true })
    expect(deleteImportRow).toHaveBeenCalledWith('tx-1', 'u1')
  })

  it('confirmarImportacao recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    expect(await confirmarImportacao('imp-1')).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(confirmImport).not.toHaveBeenCalled()
  })

  it('confirmarImportacao devolve erro quando o import já foi confirmado', async () => {
    vi.mocked(confirmImport).mockResolvedValue(false)

    expect(await confirmarImportacao('imp-1')).toEqual({
      ok: false,
      error: 'Esta importação não está aguardando revisão.',
    })
  })

  it('confirmarImportacao usa o userId da sessão', async () => {
    vi.mocked(confirmImport).mockResolvedValue(true)

    expect(await confirmarImportacao('imp-1')).toEqual({ ok: true })
    expect(confirmImport).toHaveBeenCalledWith('imp-1', 'u1')
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- importacoes/\\[id\\]/actions`
Expected: FAIL — "Failed to resolve import './actions'"

- [ ] **Step 3: Implementar `app/(app)/importacoes/[id]/actions.ts`**

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { recategorize } from '@/lib/db/transactions'
import { confirmImport, deleteImportRow } from '@/lib/db/imports'

export type Resultado = { ok: true } | { ok: false; error: string }

/**
 * Reaproveita `recategorize` do Sub-projeto 1: a checagem de posse da
 * transação e de compatibilidade de tipo da categoria já vive lá, e duplicar
 * a regra aqui criaria dois lugares para o mesmo bug.
 */
export async function recategorizarLinha(
  transactionId: string,
  categoryId: string,
): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const atualizou = await recategorize(transactionId, sessao.user.id, categoryId)
  if (!atualizou) return { ok: false, error: 'Não foi possível recategorizar.' }

  revalidatePath('/importacoes')
  return { ok: true }
}

export async function excluirLinha(transactionId: string): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const excluiu = await deleteImportRow(transactionId, sessao.user.id)
  if (!excluiu) return { ok: false, error: 'Não foi possível excluir a linha.' }

  revalidatePath('/importacoes')
  return { ok: true }
}

export async function confirmarImportacao(importId: string): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const confirmou = await confirmImport(importId, sessao.user.id)
  if (!confirmou) {
    // `confirmImport` devolve false tanto para "não é seu" quanto para "já
    // foi confirmado" — do ponto de vista do usuário legítimo, que só vê os
    // próprios imports, o caso real é sempre o segundo.
    return { ok: false, error: 'Esta importação não está aguardando revisão.' }
  }

  revalidatePath('/importacoes')
  revalidatePath('/transacoes')
  revalidatePath('/contas')
  return { ok: true }
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- importacoes/\\[id\\]/actions`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/importacoes/[id]/actions.ts" "app/(app)/importacoes/[id]/actions.test.ts"
git commit -m "feat: adiciona Server Actions de revisão de importação"
```

---

## Task 10: Tela de revisão

**Files:**
- Create: `app/(app)/importacoes/[id]/RevisaoImportacao.tsx`, `app/(app)/importacoes/[id]/page.tsx`
- Test: `app/(app)/importacoes/[id]/RevisaoImportacao.test.tsx`

**Interfaces:**
- Consumes: `ImportComLinhas` de `@/lib/db/imports`; `Category`, `Currency` de `@prisma/client`; `formatMoney` de `@/lib/finance/money`; `groupByDate` de `@/lib/finance/transactions`; `hojeLocal` de `@/lib/utils/hojeLocal`; `recategorizarLinha`, `excluirLinha`, `confirmarImportacao` de `./actions`
- Produces: `<RevisaoImportacao importacao={ImportComLinhas} categorias={Category[]} moedaBase={Currency} />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/importacoes/[id]/RevisaoImportacao.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { Category } from '@prisma/client'
import type { ImportComLinhas } from '@/lib/db/imports'
import { RevisaoImportacao } from './RevisaoImportacao'
import { recategorizarLinha, excluirLinha, confirmarImportacao } from './actions'

vi.mock('./actions', () => ({
  recategorizarLinha: vi.fn().mockResolvedValue({ ok: true }),
  excluirLinha: vi.fn().mockResolvedValue({ ok: true }),
  confirmarImportacao: vi.fn().mockResolvedValue({ ok: true }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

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

type Linha = ImportComLinhas['transactions'][number]

function linha(overrides: Partial<Linha> = {}): Linha {
  const cat = overrides.category === undefined ? categoria() : overrides.category
  return {
    id: 'tx-1',
    userId: 'u1',
    data: new Date('2026-07-20'),
    valor: 3450,
    descricao: 'Supermercado',
    tipo: 'DESPESA',
    status: 'PENDENTE_REVISAO',
    origem: 'IMPORTADA',
    accountId: 'acc-1',
    creditCardId: null,
    categoryId: cat?.id ?? null,
    installmentId: null,
    importId: 'imp-1',
    transferId: null,
    criadoEm: new Date('2026-07-20'),
    ...overrides,
    category: cat,
  } as Linha
}

function importacao(overrides: Partial<ImportComLinhas> = {}): ImportComLinhas {
  return {
    id: 'imp-1',
    userId: 'u1',
    nomeArquivo: 'extrato.csv',
    formato: 'csv',
    status: 'AGUARDANDO_REVISAO',
    totalLinhas: 1,
    totalImportadas: 1,
    totalRevisao: 0,
    erro: null,
    criadoEm: new Date('2026-07-20'),
    transactions: [linha()],
    ...overrides,
  } as ImportComLinhas
}

describe('RevisaoImportacao', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lista as linhas pendentes', () => {
    render(
      <RevisaoImportacao importacao={importacao()} categorias={[categoria()]} moedaBase="BRL" />,
    )
    expect(screen.getByText('Supermercado')).toBeInTheDocument()
  })

  it('marca linha sem categoria como pendente', () => {
    render(
      <RevisaoImportacao
        importacao={importacao({ transactions: [linha({ category: null, categoryId: null })] })}
        categorias={[categoria()]}
        moedaBase="BRL"
      />,
    )
    expect(screen.getByText('Sem categoria')).toBeInTheDocument()
  })

  it('permite recategorizar uma linha', () => {
    const transporte = categoria({ id: 'cat-transporte', nome: 'Transporte' })
    render(
      <RevisaoImportacao
        importacao={importacao()}
        categorias={[categoria(), transporte]}
        moedaBase="BRL"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Editar categoria de Supermercado' }))
    fireEvent.click(screen.getByRole('button', { name: 'Categorizar Supermercado como Transporte' }))

    expect(recategorizarLinha).toHaveBeenCalledWith('tx-1', 'cat-transporte')
  })

  it('permite excluir uma linha', () => {
    render(
      <RevisaoImportacao importacao={importacao()} categorias={[categoria()]} moedaBase="BRL" />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Excluir Supermercado' }))

    expect(excluirLinha).toHaveBeenCalledWith('tx-1')
  })

  it('confirma a importação inteira', () => {
    render(
      <RevisaoImportacao importacao={importacao()} categorias={[categoria()]} moedaBase="BRL" />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar importação' }))

    expect(confirmarImportacao).toHaveBeenCalledWith('imp-1')
  })

  it('não oferece confirmação quando a importação já foi concluída', () => {
    render(
      <RevisaoImportacao
        importacao={importacao({ status: 'CONCLUIDA' })}
        categorias={[categoria()]}
        moedaBase="BRL"
      />,
    )

    expect(screen.queryByRole('button', { name: 'Confirmar importação' })).not.toBeInTheDocument()
    expect(screen.getByText('Importação concluída.')).toBeInTheDocument()
  })

  it('mostra estado vazio quando todas as linhas foram excluídas', () => {
    render(
      <RevisaoImportacao
        importacao={importacao({ transactions: [] })}
        categorias={[categoria()]}
        moedaBase="BRL"
      />,
    )

    expect(screen.getByText('Nenhuma linha para revisar.')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- RevisaoImportacao`
Expected: FAIL — "Failed to resolve import './RevisaoImportacao'"

- [ ] **Step 3: Implementar `app/(app)/importacoes/[id]/RevisaoImportacao.tsx`**

```tsx
'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category, Currency } from '@prisma/client'
import type { ImportComLinhas } from '@/lib/db/imports'
import { formatMoney } from '@/lib/finance/money'
import { groupByDate } from '@/lib/finance/transactions'
import { hojeLocal } from '@/lib/utils/hojeLocal'
import { recategorizarLinha, excluirLinha, confirmarImportacao } from './actions'

type Linha = ImportComLinhas['transactions'][number]

interface RevisaoImportacaoProps {
  importacao: ImportComLinhas
  categorias: Category[]
  moedaBase: Currency
}

export function RevisaoImportacao({
  importacao,
  categorias,
  moedaBase,
}: RevisaoImportacaoProps) {
  const router = useRouter()
  const [categorizando, setCategorizando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const grupos = useMemo(
    () => groupByDate(importacao.transactions, hojeLocal()),
    [importacao.transactions],
  )
  const concluida = importacao.status === 'CONCLUIDA'

  function recategorizar(transactionId: string, categoryId: string) {
    setCategorizando(null)
    startTransition(async () => {
      const resultado = await recategorizarLinha(transactionId, categoryId)
      if (!resultado.ok) setErro(resultado.error)
      else router.refresh()
    })
  }

  function excluir(transactionId: string) {
    startTransition(async () => {
      const resultado = await excluirLinha(transactionId)
      if (!resultado.ok) setErro(resultado.error)
      else router.refresh()
    })
  }

  function confirmar() {
    startTransition(async () => {
      const resultado = await confirmarImportacao(importacao.id)
      if (!resultado.ok) setErro(resultado.error)
      else router.push('/transacoes')
    })
  }

  return (
    <div className="flex flex-col gap-7">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">
            {importacao.nomeArquivo}
          </h1>
          <p className="mt-0.5 text-sm text-ink-soft">
            {importacao.totalImportadas} de {importacao.totalLinhas} linhas importadas
            {importacao.totalRevisao > 0 && ` · ${importacao.totalRevisao} sem categoria`}
          </p>
        </div>
        {!concluida && importacao.transactions.length > 0 && (
          <button
            type="button"
            onClick={confirmar}
            disabled={pending}
            className="cursor-pointer rounded-control bg-accent px-4.5 py-2.5 text-[13.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? 'Confirmando...' : 'Confirmar importação'}
          </button>
        )}
      </header>

      {concluida && (
        <div className="rounded-card border border-line bg-surface p-5 text-[13.5px] text-ink-soft shadow-card">
          Importação concluída.
        </div>
      )}

      {erro && <div className="text-[12.5px] text-danger">{erro}</div>}

      {importacao.transactions.length === 0 ? (
        <div className="rounded-card border border-line bg-surface p-5 text-[13.5px] text-ink-soft shadow-card">
          Nenhuma linha para revisar.
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {grupos.map((grupo) => (
            <div key={grupo.dateLabel} className="flex flex-col gap-2">
              <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                {grupo.dateLabel}
              </div>
              <div className="rounded-card border border-line bg-surface px-5 shadow-card">
                {grupo.items.map((linha) => (
                  <LinhaRevisao
                    key={linha.id}
                    linha={linha}
                    categorias={categorias}
                    moedaBase={moedaBase}
                    somenteLeitura={concluida}
                    categorizando={categorizando === linha.id}
                    onAbrirCategorizar={() => setCategorizando(linha.id)}
                    onFecharCategorizar={() => setCategorizando(null)}
                    onRecategorizar={(categoryId) => recategorizar(linha.id, categoryId)}
                    onExcluir={() => excluir(linha.id)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface LinhaRevisaoProps {
  linha: Linha
  categorias: Category[]
  moedaBase: Currency
  somenteLeitura: boolean
  categorizando: boolean
  onAbrirCategorizar: () => void
  onFecharCategorizar: () => void
  onRecategorizar: (categoryId: string) => void
  onExcluir: () => void
}

function LinhaRevisao({
  linha,
  categorias,
  moedaBase,
  somenteLeitura,
  categorizando,
  onAbrirCategorizar,
  onFecharCategorizar,
  onRecategorizar,
  onExcluir,
}: LinhaRevisaoProps) {
  // Só categorias do mesmo tipo: pendurar categoria de receita numa despesa
  // é recusado por `recategorize` no banco, então oferecer na UI só geraria
  // erro depois do clique.
  const compativeis = categorias.filter((c) => c.tipo === linha.tipo)

  return (
    <div className="flex items-center gap-3.5 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-semibold text-ink">{linha.descricao}</div>
        <div className="relative mt-0.5">
          {somenteLeitura ? (
            <span className="text-[11.5px] text-ink-soft">
              {linha.category?.nome ?? 'Sem categoria'}
            </span>
          ) : (
            <button
              type="button"
              aria-label={`Editar categoria de ${linha.descricao}`}
              onClick={categorizando ? onFecharCategorizar : onAbrirCategorizar}
              className="cursor-pointer text-[11.5px] text-ink-soft underline decoration-dotted"
            >
              {linha.category?.nome ?? 'Sem categoria'}
            </button>
          )}

          {categorizando && (
            <div className="absolute top-6 left-0 z-10 flex max-h-56 flex-col overflow-auto rounded-[11px] border border-line bg-surface py-1 shadow-card">
              {compativeis.map((categoria) => (
                <button
                  key={categoria.id}
                  type="button"
                  aria-label={`Categorizar ${linha.descricao} como ${categoria.nome}`}
                  onClick={() => onRecategorizar(categoria.id)}
                  className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-[12.5px] text-ink hover:bg-field"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: categoria.cor }}
                  />
                  {categoria.nome}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="text-[15px] font-bold tabular-nums text-ink-strong">
        {linha.tipo === 'DESPESA' ? '-' : '+'}
        {formatMoney(linha.valor, moedaBase)}
      </div>

      {!somenteLeitura && (
        <button
          type="button"
          aria-label={`Excluir ${linha.descricao}`}
          onClick={onExcluir}
          className="cursor-pointer rounded-[9px] border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft"
        >
          Excluir
        </button>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- RevisaoImportacao`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Criar `app/(app)/importacoes/[id]/page.tsx`**

```tsx
import { notFound } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getImportComLinhas } from '@/lib/db/imports'
import { listCategories } from '@/lib/db/categories'
import { getProfile } from '@/lib/db/profile'
import { RevisaoImportacao } from './RevisaoImportacao'

export default async function RevisaoImportacaoPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const userId = (await auth())!.user!.id!

  const [importacao, categorias, perfil] = await Promise.all([
    getImportComLinhas(id, userId),
    listCategories(userId),
    getProfile(userId),
  ])

  // `getImportComLinhas` já filtra por userId, então "não encontrado" cobre
  // tanto id inexistente quanto import de outro usuário — sem revelar qual.
  if (!importacao) notFound()

  return (
    <RevisaoImportacao
      importacao={importacao}
      categorias={categorias}
      moedaBase={perfil!.moedaBase}
    />
  )
}
```

- [ ] **Step 6: Verificar tipos e rodar a suíte**

Run: `npm run typecheck && npm test`
Expected: sem erros, todos os testes passando.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)/importacoes/[id]/RevisaoImportacao.tsx" "app/(app)/importacoes/[id]/RevisaoImportacao.test.tsx" "app/(app)/importacoes/[id]/page.tsx"
git commit -m "feat: adiciona tela de revisão de importação"
```

---

## Task 11: Server Actions das regras

**Files:**
- Create: `app/(app)/transacoes/regrasActions.ts`
- Test: `app/(app)/transacoes/regrasActions.test.ts`

**Interfaces:**
- Consumes: `auth` de `@/lib/auth`; `createCategoryRule`, `toggleCategoryRule`, `deleteCategoryRule` de `@/lib/db/categoryRules`
- Produces:
  - `criarRegra(padraoDescricao: string, categoryId: string): Promise<Resultado>`
  - `alternarRegraAtiva(id: string, ativa: boolean): Promise<Resultado>`
  - `excluirRegra(id: string): Promise<Resultado>`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/transacoes/regrasActions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/categoryRules', () => ({
  createCategoryRule: vi.fn(),
  toggleCategoryRule: vi.fn(),
  deleteCategoryRule: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createCategoryRule, toggleCategoryRule, deleteCategoryRule } from '@/lib/db/categoryRules'
import { auth } from '@/lib/auth'
import { criarRegra, alternarRegraAtiva, excluirRegra } from './regrasActions'

describe('regrasActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('criarRegra recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    expect(await criarRegra('uber', 'cat-1')).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(createCategoryRule).not.toHaveBeenCalled()
  })

  it('criarRegra recusa padrão vazio', async () => {
    expect(await criarRegra('   ', 'cat-1')).toEqual({
      ok: false,
      error: 'Informe um texto para a regra.',
    })
    expect(createCategoryRule).not.toHaveBeenCalled()
  })

  it('criarRegra grava o padrão sem espaço em volta', async () => {
    vi.mocked(createCategoryRule).mockResolvedValue(true)

    expect(await criarRegra('  uber  ', 'cat-1')).toEqual({ ok: true })
    expect(createCategoryRule).toHaveBeenCalledWith('u1', 'uber', 'cat-1')
  })

  it('criarRegra devolve erro quando a categoria não é do usuário', async () => {
    vi.mocked(createCategoryRule).mockResolvedValue(false)

    expect(await criarRegra('uber', 'cat-de-outro')).toEqual({
      ok: false,
      error: 'Categoria não encontrada.',
    })
  })

  it('alternarRegraAtiva usa o userId da sessão', async () => {
    vi.mocked(toggleCategoryRule).mockResolvedValue(true)

    expect(await alternarRegraAtiva('regra-1', false)).toEqual({ ok: true })
    expect(toggleCategoryRule).toHaveBeenCalledWith('regra-1', 'u1', false)
  })

  it('alternarRegraAtiva devolve erro quando a regra não é do usuário', async () => {
    vi.mocked(toggleCategoryRule).mockResolvedValue(false)

    expect(await alternarRegraAtiva('regra-1', false)).toEqual({
      ok: false,
      error: 'Não foi possível atualizar a regra.',
    })
  })

  it('excluirRegra usa o userId da sessão', async () => {
    vi.mocked(deleteCategoryRule).mockResolvedValue(true)

    expect(await excluirRegra('regra-1')).toEqual({ ok: true })
    expect(deleteCategoryRule).toHaveBeenCalledWith('regra-1', 'u1')
  })

  it('excluirRegra devolve erro quando a regra não é do usuário', async () => {
    vi.mocked(deleteCategoryRule).mockResolvedValue(false)

    expect(await excluirRegra('regra-1')).toEqual({
      ok: false,
      error: 'Não foi possível excluir a regra.',
    })
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- regrasActions`
Expected: FAIL — "Failed to resolve import './regrasActions'"

- [ ] **Step 3: Implementar `app/(app)/transacoes/regrasActions.ts`**

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import {
  createCategoryRule,
  toggleCategoryRule,
  deleteCategoryRule,
} from '@/lib/db/categoryRules'

export type Resultado = { ok: true } | { ok: false; error: string }

/**
 * Padrão vazio é recusado aqui, e não só no matching: uma regra com padrão
 * em branco casaria com toda descrição e categorizaria o extrato inteiro de
 * uma vez. `matchRule` também ignora esse caso, como defesa em profundidade.
 */
export async function criarRegra(
  padraoDescricao: string,
  categoryId: string,
): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const padrao = padraoDescricao.trim()
  if (padrao === '') return { ok: false, error: 'Informe um texto para a regra.' }

  const criou = await createCategoryRule(sessao.user.id, padrao, categoryId)
  if (!criou) return { ok: false, error: 'Categoria não encontrada.' }

  revalidatePath('/transacoes')
  return { ok: true }
}

export async function alternarRegraAtiva(id: string, ativa: boolean): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const atualizou = await toggleCategoryRule(id, sessao.user.id, ativa)
  if (!atualizou) return { ok: false, error: 'Não foi possível atualizar a regra.' }

  revalidatePath('/transacoes')
  return { ok: true }
}

export async function excluirRegra(id: string): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) return { ok: false, error: 'Sessão expirada.' }

  const excluiu = await deleteCategoryRule(id, sessao.user.id)
  if (!excluiu) return { ok: false, error: 'Não foi possível excluir a regra.' }

  revalidatePath('/transacoes')
  return { ok: true }
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- regrasActions`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/transacoes/regrasActions.ts" "app/(app)/transacoes/regrasActions.test.ts"
git commit -m "feat: adiciona Server Actions de regras de categorização"
```

---

## Task 12: Aba de regras no modal de Categorias

**Files:**
- Create: `app/(app)/transacoes/RegrasTab.tsx`
- Test: `app/(app)/transacoes/RegrasTab.test.tsx`
- Modify: `app/(app)/transacoes/CategoriasModal.tsx`, `app/(app)/transacoes/TransacoesView.tsx`, `app/(app)/transacoes/page.tsx`

**Interfaces:**
- Consumes: `RegraComCategoria` de `@/lib/db/categoryRules`; `Category` de `@prisma/client`; `criarRegra`, `alternarRegraAtiva`, `excluirRegra` de `./regrasActions`
- Produces: `<RegrasTab regras={RegraComCategoria[]} categorias={Category[]} />`

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/(app)/transacoes/RegrasTab.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { Category } from '@prisma/client'
import type { RegraComCategoria } from '@/lib/db/categoryRules'
import { RegrasTab } from './RegrasTab'
import { criarRegra, alternarRegraAtiva, excluirRegra } from './regrasActions'

vi.mock('./regrasActions', () => ({
  criarRegra: vi.fn().mockResolvedValue({ ok: true }),
  alternarRegraAtiva: vi.fn().mockResolvedValue({ ok: true }),
  excluirRegra: vi.fn().mockResolvedValue({ ok: true }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

function categoria(overrides: Partial<Category> = {}): Category {
  return {
    id: 'cat-1',
    userId: 'u1',
    nome: 'Transporte',
    icone: '🚗',
    cor: 'oklch(50% 0.13 70)',
    tipo: 'DESPESA',
    parentId: null,
    ...overrides,
  }
}

function regra(overrides: Partial<RegraComCategoria> = {}): RegraComCategoria {
  const cat = overrides.category ?? categoria()
  return {
    id: 'regra-1',
    userId: 'u1',
    padraoDescricao: 'uber',
    categoryId: cat.id,
    ativa: true,
    criadoEm: new Date('2026-07-20'),
    ...overrides,
    category: cat,
  }
}

describe('RegrasTab', () => {
  beforeEach(() => vi.clearAllMocks())

  it('mostra estado vazio quando não há regras', () => {
    render(<RegrasTab regras={[]} categorias={[categoria()]} />)
    expect(screen.getByText('Nenhuma regra ainda.')).toBeInTheDocument()
  })

  it('lista as regras existentes com a categoria', () => {
    render(<RegrasTab regras={[regra()]} categorias={[categoria()]} />)

    expect(screen.getByText('uber')).toBeInTheDocument()
    expect(screen.getByText('Transporte')).toBeInTheDocument()
  })

  it('cria uma regra nova', () => {
    render(<RegrasTab regras={[]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: '+ Nova regra' }))
    fireEvent.change(screen.getByPlaceholderText('Texto na descrição (ex: uber)'), {
      target: { value: 'ifood' },
    })
    fireEvent.change(screen.getByLabelText('Categoria da regra'), { target: { value: 'cat-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(criarRegra).toHaveBeenCalledWith('ifood', 'cat-1')
  })

  it('mantém o salvar desabilitado enquanto o padrão está vazio', () => {
    render(<RegrasTab regras={[]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: '+ Nova regra' }))

    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled()
  })

  it('desativa uma regra ativa', () => {
    render(<RegrasTab regras={[regra({ ativa: true })]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Desativar regra uber' }))

    expect(alternarRegraAtiva).toHaveBeenCalledWith('regra-1', false)
  })

  it('reativa uma regra inativa', () => {
    render(<RegrasTab regras={[regra({ ativa: false })]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Ativar regra uber' }))

    expect(alternarRegraAtiva).toHaveBeenCalledWith('regra-1', true)
  })

  it('exclui uma regra', () => {
    render(<RegrasTab regras={[regra()]} categorias={[categoria()]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Excluir regra uber' }))

    expect(excluirRegra).toHaveBeenCalledWith('regra-1')
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- RegrasTab`
Expected: FAIL — "Failed to resolve import './RegrasTab'"

- [ ] **Step 3: Implementar `app/(app)/transacoes/RegrasTab.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils/cn'
import type { Category } from '@prisma/client'
import type { RegraComCategoria } from '@/lib/db/categoryRules'
import { criarRegra, alternarRegraAtiva, excluirRegra } from './regrasActions'

interface RegrasTabProps {
  regras: RegraComCategoria[]
  categorias: Category[]
}

export function RegrasTab({ regras, categorias }: RegrasTabProps) {
  const router = useRouter()
  const [adicionando, setAdicionando] = useState(false)
  const [padrao, setPadrao] = useState('')
  const [categoryId, setCategoryId] = useState(categorias[0]?.id ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function alternarAdicionar() {
    setAdicionando((a) => !a)
    setPadrao('')
    setCategoryId(categorias[0]?.id ?? '')
    setErro(null)
  }

  function executar(acao: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    startTransition(async () => {
      const resultado = await acao()
      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
      setErro(null)
      router.refresh()
    })
  }

  function salvar() {
    executar(async () => {
      const resultado = await criarRegra(padrao, categoryId)
      if (resultado.ok) alternarAdicionar()
      return resultado
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={alternarAdicionar}
          className="cursor-pointer rounded-[9px] border border-line px-3 py-1.75 text-[12px] font-semibold text-ink"
        >
          {adicionando ? 'Cancelar' : '+ Nova regra'}
        </button>
      </div>

      {adicionando && (
        <div className="flex flex-col gap-2.5 rounded-[11px] border border-line bg-field p-3.5">
          <input
            type="text"
            value={padrao}
            onChange={(e) => setPadrao(e.target.value)}
            placeholder="Texto na descrição (ex: uber)"
            className="rounded-[9px] border border-field-line bg-surface px-3 py-2.25 text-[13.5px] text-ink outline-none focus:border-accent"
          />
          <select
            aria-label="Categoria da regra"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="cursor-pointer rounded-[9px] border border-field-line bg-surface px-3 py-2.25 text-[13.5px] text-ink outline-none focus:border-accent"
          >
            {categorias.map((categoria) => (
              <option key={categoria.id} value={categoria.id}>
                {categoria.nome}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={alternarAdicionar}
              className="cursor-pointer rounded-[9px] border border-line px-3.5 py-2 text-[12.5px] font-semibold text-ink"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvar}
              disabled={pending || padrao.trim() === '' || categoryId === ''}
              className="cursor-pointer rounded-[9px] bg-accent px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      )}

      {erro && <div className="text-[12.5px] text-danger">{erro}</div>}

      {regras.length === 0 ? (
        <p className="text-[13px] text-ink-soft">Nenhuma regra ainda.</p>
      ) : (
        <div className="flex flex-col">
          {regras.map((regra) => (
            <div
              key={regra.id}
              className="flex items-center gap-3 border-b border-line py-2.75 last:border-b-0"
            >
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: regra.category.cor }}
              />
              <div className={cn('min-w-0 flex-1', !regra.ativa && 'opacity-50')}>
                <div className="text-[13.5px] text-ink">{regra.padraoDescricao}</div>
                <div className="mt-0.5 text-[11.5px] text-ink-soft">{regra.category.nome}</div>
              </div>
              <button
                type="button"
                aria-label={`${regra.ativa ? 'Desativar' : 'Ativar'} regra ${regra.padraoDescricao}`}
                onClick={() => executar(() => alternarRegraAtiva(regra.id, !regra.ativa))}
                disabled={pending}
                className="cursor-pointer rounded-[9px] border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
              >
                {regra.ativa ? 'Ativa' : 'Inativa'}
              </button>
              <button
                type="button"
                aria-label={`Excluir regra ${regra.padraoDescricao}`}
                onClick={() => executar(() => excluirRegra(regra.id))}
                disabled={pending}
                className="cursor-pointer rounded-[9px] border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
              >
                Excluir
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- RegrasTab`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Ligar a aba no `CategoriasModal.tsx`**

Adicionar os imports no topo do arquivo:

```tsx
import type { RegraComCategoria } from '@/lib/db/categoryRules'
import { RegrasTab } from './RegrasTab'
```

Adicionar `regras` às props (a interface passa a ser):

```tsx
interface CategoriasModalProps {
  aberto: boolean
  onFechar: () => void
  categorias: Category[]
  percentualDespesaPorCategoria: Map<string, number>
  regras: RegraComCategoria[]
}
```

E na desestruturação do componente, acrescentar `regras`:

```tsx
export function CategoriasModal({
  aberto,
  onFechar,
  categorias,
  percentualDespesaPorCategoria,
  regras,
}: CategoriasModalProps) {
```

Adicionar o estado da aba junto aos outros `useState`:

```tsx
  const [aba, setAba] = useState<'categorias' | 'regras'>('categorias')
```

Substituir o bloco das duas abas (hoje com a de regras desabilitada) por:

```tsx
        <div className="flex gap-1.5 rounded-[9px] bg-field p-1">
          <button
            type="button"
            onClick={() => setAba('categorias')}
            className={cn(
              'flex flex-1 cursor-pointer items-center justify-center rounded-[7px] py-2 text-center text-[13px] transition-colors',
              aba === 'categorias' ? 'bg-accent text-white' : 'text-ink-soft',
            )}
          >
            Categorias
          </button>
          <button
            type="button"
            onClick={() => setAba('regras')}
            className={cn(
              'flex flex-1 cursor-pointer items-center justify-center rounded-[7px] py-2 text-center text-[13px] transition-colors',
              aba === 'regras' ? 'bg-accent text-white' : 'text-ink-soft',
            )}
          >
            Regras automáticas
          </button>
        </div>
```

O modal hoje tem, entre o bloco das abas e o botão "Fechar", três blocos JSX consecutivos que formam o conteúdo de categorias:

1. `<div className="flex items-center justify-end">` com o botão `{adicionando ? 'Cancelar' : '+ Nova categoria'}`
2. `{adicionando && (<div className="flex flex-col gap-2.5 rounded-[11px] ...">...</div>)}` — o formulário de nova categoria
3. `<div className="flex flex-col">{categorias.map((cat) => {...})}</div>` — a lista

Envolver os três, sem alterá-los internamente, e adicionar a aba de regras como alternativa:

```tsx
        {aba === 'categorias' ? (
          <>
            {/* os três blocos acima, movidos para cá sem modificação */}
          </>
        ) : (
          <RegrasTab regras={regras} categorias={categorias} />
        )}
```

Em `fechar()`, restaurar a aba junto do resto do estado, para o modal não reabrir na aba de regras:

```tsx
  function fechar() {
    setAdicionando(false)
    setErro(null)
    setAba('categorias')
    onFechar()
  }
```

- [ ] **Step 6: Passar `regras` do page até o modal**

Em `app/(app)/transacoes/page.tsx`, acrescentar a consulta e a prop:

```tsx
import { listCategoryRules } from '@/lib/db/categoryRules'
```

```tsx
  const [transacoes, categorias, contas, perfil, regras] = await Promise.all([
    listTransactions(userId),
    listCategories(userId),
    listAccounts(userId),
    getProfile(userId),
    listCategoryRules(userId),
  ])
```

```tsx
    <TransacoesView
      transacoesIniciais={transacoes}
      categorias={categorias}
      contas={contas}
      moedaBase={perfil!.moedaBase}
      nomeUsuario={perfil!.nome}
      email={sessao.user!.email ?? ''}
      regras={regras}
    />
```

Em `app/(app)/transacoes/TransacoesView.tsx`, acrescentar `regras` à interface de props, à desestruturação do componente, e repassar ao `<CategoriasModal>`:

```tsx
import type { RegraComCategoria } from '@/lib/db/categoryRules'
```

```tsx
interface TransacoesViewProps {
  transacoesIniciais: TransacaoComRelacoes[]
  categorias: Category[]
  contas: ContaComCartoes[]
  moedaBase: Currency
  nomeUsuario: string
  email: string
  regras: RegraComCategoria[]
}
```

```tsx
      <CategoriasModal
        aberto={categoriasPainelAberto}
        onFechar={() => setCategoriasPainelAberto(false)}
        categorias={categorias}
        percentualDespesaPorCategoria={percentualDespesaPorCategoria}
        regras={regras}
      />
```

- [ ] **Step 7: Atualizar os testes existentes de `TransacoesView`**

Os testes de `app/(app)/transacoes/TransacoesView.test.tsx` renderizam `<TransacoesView>` sem a prop nova e vão falhar no typecheck. Acrescentar `regras={[]}` a cada `render(<TransacoesView ... />)` do arquivo.

- [ ] **Step 8: Rodar a suíte inteira**

Run: `npm run typecheck && npm test`
Expected: sem erros, todos os testes passando.

- [ ] **Step 9: Commit**

```bash
git add "app/(app)/transacoes/RegrasTab.tsx" "app/(app)/transacoes/RegrasTab.test.tsx" "app/(app)/transacoes/CategoriasModal.tsx" "app/(app)/transacoes/TransacoesView.tsx" "app/(app)/transacoes/TransacoesView.test.tsx" "app/(app)/transacoes/page.tsx"
git commit -m "feat: habilita a aba de regras automáticas no modal de categorias"
```

---

## Task 13: E2E do fluxo completo

**Files:**
- Create: `e2e/importacao.spec.ts`

**Interfaces:**
- Consumes: a aplicação inteira, pela UI
- Produces: nada consumido por outras tasks

- [ ] **Step 1: Criar `e2e/importacao.spec.ts`**

```ts
import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// Mesma URL do banco de teste de e2e/nucleo-financeiro.spec.ts — o processo
// do test runner é separado do dev server, então a conexão é montada direto
// em vez de passar pelo singleton do app.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function emailUnico() {
  return `teste-importacao-${Date.now()}@exemplo.com`
}

const CSV_EXTRATO = [
  'Data,Valor,Identificador,Descrição',
  '2026-07-20,-34.50,id-1,Supermercado Extra',
  '2026-07-21,-22.00,id-2,UBER TRIP 001',
  '2026-07-22,5000.00,id-3,Salário',
].join('\n')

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

async function semearConta(email: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } })
  await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      instituicao: 'Nubank',
      saldoAtual: 100_000,
    },
  })
}

test.afterAll(async () => {
  await prisma.$disconnect()
})

test('importa um extrato, revisa e confirma', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  await semearConta(email)

  // Cria uma regra para "uber", que deve pré-categorizar a linha do Uber.
  await page.goto('/transacoes')
  await page.getByRole('button', { name: 'Categorias e regras' }).click()
  const modal = page.getByRole('dialog', { name: 'Categorias e regras' })
  await modal.getByRole('button', { name: 'Regras automáticas' }).click()
  await modal.getByRole('button', { name: '+ Nova regra' }).click()
  await modal.getByPlaceholder('Texto na descrição (ex: uber)').fill('uber')
  await modal.getByLabel('Categoria da regra').selectOption({ label: 'Transporte' })
  await modal.getByRole('button', { name: 'Salvar' }).click()
  await expect(modal.getByText('uber')).toBeVisible()
  await modal.getByRole('button', { name: 'Fechar' }).click()

  // Sobe o extrato.
  await page.goto('/importacoes')
  await page.getByRole('button', { name: 'Conta corrente' }).click()
  await page.getByLabel('Arquivo CSV').setInputFiles({
    name: 'extrato.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(CSV_EXTRATO),
  })
  await page.getByRole('button', { name: 'Importar' }).click()

  // Cai na revisão com as três linhas, e a do Uber já categorizada.
  await expect(page).toHaveURL(/\/importacoes\/[^/]+$/)
  await expect(page.getByText('Supermercado Extra')).toBeVisible()
  await expect(page.getByText('UBER TRIP 001')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Editar categoria de UBER TRIP 001' }),
  ).toHaveText('Transporte')

  // Exclui uma linha e confirma o resto.
  await page.getByRole('button', { name: 'Excluir Salário' }).click()
  await expect(page.getByText('Salário')).toHaveCount(0)

  await page.getByRole('button', { name: 'Confirmar importação' }).click()

  // As linhas confirmadas aparecem em Transações.
  await expect(page).toHaveURL('/transacoes')
  await expect(page.getByText('Supermercado Extra')).toBeVisible()
  await expect(page.getByText('UBER TRIP 001')).toBeVisible()
  await expect(page.getByText('Salário')).toHaveCount(0)
})

test('reimportar o mesmo arquivo pula as duplicatas', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  await semearConta(email)

  async function importar() {
    await page.goto('/importacoes')
    await page.getByRole('button', { name: 'Conta corrente' }).click()
    await page.getByLabel('Arquivo CSV').setInputFiles({
      name: 'extrato.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(CSV_EXTRATO),
    })
    await page.getByRole('button', { name: 'Importar' }).click()
    await expect(page).toHaveURL(/\/importacoes\/[^/]+$/)
  }

  await importar()
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await expect(page).toHaveURL('/transacoes')

  // Segundo upload do mesmo arquivo: nada de novo para revisar.
  await importar()
  await expect(page.getByText('Nenhuma linha para revisar.')).toBeVisible()
})

test('rejeita arquivo que não é um extrato do Nubank', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  await semearConta(email)

  await page.goto('/importacoes')
  await page.getByRole('button', { name: 'Conta corrente' }).click()
  await page.getByLabel('Arquivo CSV').setInputFiles({
    name: 'errado.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('coluna1,coluna2\nvalor1,valor2'),
  })
  await page.getByRole('button', { name: 'Importar' }).click()

  await expect(page.getByText(/não parece um extrato do Nubank/)).toBeVisible()
  await expect(page).toHaveURL('/importacoes')
})
```

- [ ] **Step 2: Rodar o E2E**

Pré-requisito: banco de teste rodando (`docker compose up -d`).

Run: `npm run test:e2e -- importacao`
Expected: PASS — os três testes passando.

- [ ] **Step 3: Rodar a suíte completa**

Run: `npm run typecheck && npm test && npm run test:e2e`
Expected: sem erros, tudo passando.

- [ ] **Step 4: Commit**

```bash
git add e2e/importacao.spec.ts
git commit -m "test: adiciona E2E do fluxo de importação"
```

---

## Validação final contra arquivo real

O formato de CSV documentado na seção 5 da spec é premissa, não fato verificado. Depois da Task 13, com um export real do Nubank em mãos:

- [ ] Exportar um extrato real e uma fatura real do Nubank
- [ ] Conferir os cabeçalhos contra `CABECALHO_ESPERADO` dos dois parsers
- [ ] Conferir formato de data, separador decimal e encoding
- [ ] Se divergirem, ajustar o parser e acrescentar uma fixture com o formato real ao arquivo de teste correspondente
