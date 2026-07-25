# Echo — Fundação (Sub-projeto 0) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a fundação do Echo — projeto configurado, schema completo, design system, autenticação, onboarding de 9 passos e shell autenticado navegável.

**Architecture:** Next.js (App Router) como aplicação única: Server Components leem via `lib/db/`, Server Actions escrevem validando com zod e delegando regras a `lib/finance/`. `lib/finance/` é código puro — não importa React nem Prisma — o que o torna testável sem banco e sem browser. Estilo via Tailwind v4, com os tokens do design declarados em `@theme` e trocados por tema num seletor `[data-theme]`.

**Tech Stack:** Next.js 15+, React 19, TypeScript (strict), Tailwind CSS v4, PostgreSQL, Prisma, Auth.js v5, zod, Vitest, Playwright.

## Global Constraints

Toda task herda estas regras. Elas vêm da spec (`docs/superpowers/specs/2026-07-25-echo-fundacao-design.md`) e não são negociáveis durante a implementação:

- **Valores monetários são inteiros em centavos (`Int`), nunca ponto flutuante.** Toda aritmética passa por `lib/finance/money.ts`.
- **Sem conversão de câmbio.** Cada conta exibe sua própria moeda. O campo existe, a conversão não.
- **`Transaction` pertence a uma `Account` OU a um `CreditCard`, nunca aos dois.** Garantido por `CHECK` no banco, não só na aplicação.
- **Transações importadas nascem com `status = PENDENTE_REVISAO`.** Nunca confirmadas direto pelo parser.
- **Transferência é um par de `Transaction` ligadas por `transferId`** — saída na origem, entrada no destino. Excluídas de agregações de receita/despesa.
- **`lib/finance/` não importa React nem Prisma.** Funções puras sobre tipos de domínio.
- **Componentes nunca chamam Prisma direto.** Passam por `lib/db/`.
- **TypeScript em modo `strict`.** Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- **Toda entidade de domínio tem `userId` com índice.**
- **Idioma da interface: português do Brasil.** Nomes de código em inglês, textos visíveis em português, copiados literalmente do design.

### Decisões de implementação tomadas neste plano

Três pontos que a spec deixou em aberto e que fecho aqui, com o porquê:

1. **Tailwind CSS v4, com os tokens do design em `@theme`.** As cores `oklch` e medidas do design viram variáveis de tema, que geram utilitários (`bg-canvas`, `text-ink`, `rounded-card`). O tema escuro sobrescreve as **mesmas variáveis** sob `[data-theme='dark']` — como os utilitários compilam para `var(--color-…)`, a troca é automática e nenhum componente precisa de variantes `dark:`. Medidas fora da escala padrão (14.5px, 13.5px) usam valores arbitrários, que são idiomáticos em Tailwind.
2. **Login com Apple fica para depois.** Exige conta paga no Apple Developer Program (US$ 99/ano). O design mostra o botão; a Task 7 o renderiza desabilitado com tooltip "em breve". Google e e-mail/senha ficam funcionais. Habilitar Apple depois é adicionar um provider ao Auth.js — não muda arquitetura.
3. **Docker Compose para o Postgres local.** Evita depender de instalação global e mantém o ambiente reproduzível.

---

## Estrutura de arquivos

Arquivos criados por este plano, e a responsabilidade de cada um:

```
docker-compose.yml            Postgres local
.env.example                  Variáveis necessárias, sem valores reais
prisma/schema.prisma          Todas as entidades do domínio
vitest.config.ts              Config de teste unitário/integração
playwright.config.ts          Config E2E

lib/
  finance/
    money.ts                  Aritmética e formatação monetária. Puro.
    money.test.ts
    types.ts                  Tipos de domínio compartilhados
  onboarding/
    steps.ts                  Máquina de passos do onboarding. Pura.
    steps.test.ts
  db/
    client.ts                 Singleton do Prisma
    profile.ts                Queries de UserProfile
  auth/
    config.ts                 Configuração Auth.js
    index.ts                  Exports: auth, signIn, signOut, handlers
  utils/
    cn.ts                     Merge de classes Tailwind

app/
  layout.tsx                  Root layout, fontes, ThemeProvider
  globals.css                 @theme com os tokens + tema escuro + keyframes
  (auth)/login/page.tsx       Login e cadastro
  (auth)/actions.ts           Server Action de cadastro por e-mail
  (onboarding)/
    boas-vindas/page.tsx      Tela de boas-vindas
    onboarding/page.tsx       Fluxo de 9 passos
    actions.ts                Server Action que persiste UserProfile
  (app)/
    layout.tsx                Shell autenticado
    dashboard/page.tsx        Placeholder "em construção"
    [demais áreas]/page.tsx   Placeholders
  api/auth/[...nextauth]/route.ts

components/
  ui/
    Button.tsx                Primitivos, estilizados com Tailwind
    Input.tsx
    Card.tsx
    ThemeProvider.tsx         Contexto de tema + persistência
    ThemeToggle.tsx
  layout/
    Sidebar.tsx
    EmConstrucao.tsx          Estado vazio das áreas não implementadas

e2e/
  onboarding.spec.ts          Fluxo completo E2E
```

---

## Task 1: Setup do projeto e infraestrutura de testes

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `docker-compose.yml`, `.env.example`, `.gitignore`
- Create: `app/layout.tsx`, `app/page.tsx`
- Test: `lib/smoke.test.ts`

**Interfaces:**
- Consumes: nada (primeira task)
- Produces: projeto executável com `npm run dev`, `npm test` funcionando

- [ ] **Step 1: Criar o projeto Next.js**

```bash
npx create-next-app@latest . --typescript --app --tailwind --eslint --src-dir=false --import-alias="@/*" --use-npm
```

Responder "No" se perguntar sobre Turbopack — não é necessário e adiciona variável de ambiente.

Confirmar que veio o Tailwind v4: `npm ls tailwindcss` deve mostrar `4.x`. Se vier `3.x`, rodar `npm install tailwindcss@latest @tailwindcss/postcss@latest` e ajustar `postcss.config.mjs` para usar `'@tailwindcss/postcss': {}` como único plugin.

- [ ] **Step 2: Instalar dependências de teste e utilitários de classe**

```bash
npm install -D vitest @vitejs/plugin-react vite-tsconfig-paths @testing-library/react @testing-library/jest-dom jsdom
npm install clsx tailwind-merge
```

- [ ] **Step 3: Criar `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    exclude: ['**/node_modules/**', '**/e2e/**'],
  },
})
```

- [ ] **Step 4: Criar `vitest.setup.ts`**

```ts
import '@testing-library/jest-dom/vitest'
```

- [ ] **Step 5: Adicionar scripts ao `package.json`**

Dentro de `"scripts"`, adicionar:

```json
"test": "vitest run",
"test:watch": "vitest",
"typecheck": "tsc --noEmit"
```

- [ ] **Step 6: Escrever o teste de fumaça**

Criar `lib/smoke.test.ts`:

```ts
import { describe, it, expect } from 'vitest'

describe('infraestrutura de teste', () => {
  it('executa testes', () => {
    expect(1 + 1).toBe(2)
  })
})
```

- [ ] **Step 7: Rodar o teste**

Run: `npm test`
Expected: PASS — 1 teste passando. Se falhar, o problema é configuração do Vitest, não o teste.

- [ ] **Step 8: Criar `docker-compose.yml`**

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: echo
      POSTGRES_PASSWORD: echo_local
      POSTGRES_DB: echo
    ports:
      - '5432:5432'
    volumes:
      - echo_pgdata:/var/lib/postgresql/data

volumes:
  echo_pgdata:
```

- [ ] **Step 9: Criar `.env.example`**

```bash
DATABASE_URL="postgresql://echo:echo_local@localhost:5432/echo?schema=public"
AUTH_SECRET=""
AUTH_GOOGLE_ID=""
AUTH_GOOGLE_SECRET=""
```

- [ ] **Step 10: Garantir que `.env` está no `.gitignore`**

Verificar que `.gitignore` contém a linha `.env`. O `create-next-app` já inclui `.env*`, mas confirme — commitar credenciais é irreversível depois de um push.

- [ ] **Step 11: Subir o banco e verificar**

Run: `docker compose up -d && docker compose ps`
Expected: serviço `db` com status `running`.

- [ ] **Step 12: Commit**

```bash
git add -A
git commit -m "chore: configura Next.js, Vitest e Postgres local"
```

---

## Task 2: `lib/finance/money.ts`

Primeira peça real, e de propósito: todo cálculo do produto depende dela.

**Files:**
- Create: `lib/finance/money.ts`
- Test: `lib/finance/money.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `type Cents = number` (branded)
  - `type Currency = 'BRL' | 'USD' | 'EUR' | 'GBP'`
  - `fromDecimal(value: number): Cents`
  - `toDecimal(cents: Cents): number`
  - `parseMoney(input: string, currency: Currency): Cents | null`
  - `formatMoney(cents: Cents, currency: Currency): string`
  - `addMoney(a: Cents, b: Cents): Cents`
  - `subtractMoney(a: Cents, b: Cents): Cents`
  - `sumMoney(values: Cents[]): Cents`
  - `multiplyMoney(cents: Cents, factor: number): Cents`
  - `splitInstallments(total: Cents, count: number): Cents[]`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/finance/money.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import {
  fromDecimal, toDecimal, parseMoney, formatMoney,
  addMoney, subtractMoney, sumMoney, multiplyMoney, splitInstallments,
} from './money'

describe('conversão', () => {
  it('converte decimal para centavos', () => {
    expect(fromDecimal(12.34)).toBe(1234)
    expect(fromDecimal(0.1)).toBe(10)
    expect(fromDecimal(0)).toBe(0)
  })

  it('arredonda meio centavo para cima', () => {
    expect(fromDecimal(0.005)).toBe(1)
  })

  it('converte centavos para decimal', () => {
    expect(toDecimal(1234)).toBe(12.34)
  })

  it('evita o erro clássico de ponto flutuante', () => {
    // 0.1 + 0.2 === 0.30000000000000004 em float
    expect(addMoney(fromDecimal(0.1), fromDecimal(0.2))).toBe(fromDecimal(0.3))
  })
})

describe('parseMoney', () => {
  it('lê formato brasileiro com separador de milhar', () => {
    expect(parseMoney('1.234,56', 'BRL')).toBe(123456)
  })

  it('lê formato brasileiro sem separador de milhar', () => {
    expect(parseMoney('12,34', 'BRL')).toBe(1234)
  })

  it('lê formato americano', () => {
    expect(parseMoney('1,234.56', 'USD')).toBe(123456)
  })

  it('ignora símbolo de moeda e espaços', () => {
    expect(parseMoney('R$ 1.234,56', 'BRL')).toBe(123456)
  })

  it('lê valor negativo', () => {
    expect(parseMoney('-12,34', 'BRL')).toBe(-1234)
  })

  it('lê inteiro sem casas decimais', () => {
    expect(parseMoney('1500', 'BRL')).toBe(150000)
  })

  it('retorna null para entrada inválida', () => {
    expect(parseMoney('abc', 'BRL')).toBeNull()
    expect(parseMoney('', 'BRL')).toBeNull()
  })
})

describe('formatMoney', () => {
  it('formata em reais', () => {
    //   é o espaço não-quebrável que o Intl insere
    expect(formatMoney(123456, 'BRL')).toBe('R$ 1.234,56')
  })

  it('formata zero', () => {
    expect(formatMoney(0, 'BRL')).toBe('R$ 0,00')
  })

  it('formata negativo', () => {
    expect(formatMoney(-1234, 'BRL')).toBe('-R$ 12,34')
  })
})

describe('aritmética', () => {
  it('soma e subtrai', () => {
    expect(addMoney(1000, 234)).toBe(1234)
    expect(subtractMoney(1000, 234)).toBe(766)
  })

  it('soma lista vazia como zero', () => {
    expect(sumMoney([])).toBe(0)
  })

  it('soma lista de valores', () => {
    expect(sumMoney([1000, 234, -100])).toBe(1134)
  })

  it('multiplica arredondando para o centavo mais próximo', () => {
    expect(multiplyMoney(1000, 0.155)).toBe(155)
    expect(multiplyMoney(333, 3)).toBe(999)
  })
})

describe('splitInstallments', () => {
  it('divide valor exato em parcelas iguais', () => {
    expect(splitInstallments(30000, 3)).toEqual([10000, 10000, 10000])
  })

  it('coloca o resto na primeira parcela', () => {
    // R$ 100,00 em 3x = 33,34 + 33,33 + 33,33
    expect(splitInstallments(10000, 3)).toEqual([3334, 3333, 3333])
  })

  it('a soma das parcelas é sempre igual ao total', () => {
    for (const total of [10000, 9999, 1, 123457]) {
      for (const count of [2, 3, 6, 7, 12]) {
        expect(sumMoney(splitInstallments(total, count))).toBe(total)
      }
    }
  })

  it('rejeita número de parcelas inválido', () => {
    expect(() => splitInstallments(10000, 0)).toThrow()
    expect(() => splitInstallments(10000, -1)).toThrow()
  })
})
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- money`
Expected: FAIL — "Failed to resolve import './money'"

- [ ] **Step 3: Implementar `lib/finance/money.ts`**

```ts
/**
 * Valores monetários em centavos inteiros. Nunca use `number` cru para
 * dinheiro no resto do código — ponto flutuante acumula erro de
 * arredondamento que só aparece depois de muitas operações.
 */
export type Cents = number

export type Currency = 'BRL' | 'USD' | 'EUR' | 'GBP'

const LOCALE_BY_CURRENCY: Record<Currency, string> = {
  BRL: 'pt-BR',
  USD: 'en-US',
  EUR: 'de-DE',
  GBP: 'en-GB',
}

/** Moedas cujo formato usa vírgula como separador decimal. */
const COMMA_DECIMAL: ReadonlySet<Currency> = new Set<Currency>(['BRL', 'EUR'])

export function fromDecimal(value: number): Cents {
  return Math.round(value * 100)
}

export function toDecimal(cents: Cents): number {
  return cents / 100
}

/**
 * Lê uma string digitada pelo usuário ou vinda de um arquivo importado.
 * Retorna null em vez de lançar: entrada inválida é caso esperado, não erro.
 */
export function parseMoney(input: string, currency: Currency): Cents | null {
  const trimmed = input.trim()
  if (trimmed === '') return null

  // Remove tudo que não seja dígito, separador ou sinal de negativo.
  let cleaned = trimmed.replace(/[^\d.,-]/g, '')
  if (cleaned === '' || cleaned === '-') return null

  const negative = cleaned.startsWith('-')
  if (negative) cleaned = cleaned.slice(1)

  if (COMMA_DECIMAL.has(currency)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.')
  } else {
    cleaned = cleaned.replace(/,/g, '')
  }

  const parsed = Number(cleaned)
  if (!Number.isFinite(parsed)) return null

  const cents = fromDecimal(parsed)
  return negative ? -cents : cents
}

export function formatMoney(cents: Cents, currency: Currency): string {
  return new Intl.NumberFormat(LOCALE_BY_CURRENCY[currency], {
    style: 'currency',
    currency,
  }).format(toDecimal(cents))
}

export function addMoney(a: Cents, b: Cents): Cents {
  return a + b
}

export function subtractMoney(a: Cents, b: Cents): Cents {
  return a - b
}

export function sumMoney(values: Cents[]): Cents {
  return values.reduce((total, value) => total + value, 0)
}

export function multiplyMoney(cents: Cents, factor: number): Cents {
  return Math.round(cents * factor)
}

/**
 * Divide um total em parcelas. O resto da divisão vai para a primeira
 * parcela — convenção do mercado brasileiro. A soma das parcelas é sempre
 * exatamente igual ao total, que é a propriedade que importa.
 */
export function splitInstallments(total: Cents, count: number): Cents[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`Número de parcelas inválido: ${count}`)
  }

  const base = Math.floor(total / count)
  const remainder = total - base * count

  return Array.from({ length: count }, (_, index) =>
    index === 0 ? base + remainder : base,
  )
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- money`
Expected: PASS — todos os testes passando.

- [ ] **Step 5: Commit**

```bash
git add lib/finance/money.ts lib/finance/money.test.ts
git commit -m "feat: adiciona helper de valores monetários em centavos"
```

---

## Task 3: Schema Prisma e conexão com o banco

**Files:**
- Create: `prisma/schema.prisma`, `lib/db/client.ts`, `lib/finance/types.ts`
- Modify: `package.json` (scripts do Prisma)

**Interfaces:**
- Consumes: `Currency` de `lib/finance/money.ts`
- Produces: `prisma` (cliente singleton) de `lib/db/client.ts`; todos os modelos e enums do domínio

- [ ] **Step 1: Instalar o Prisma**

```bash
npm install prisma @prisma/client
npx prisma init --datasource-provider postgresql
```

- [ ] **Step 2: Escrever o schema completo**

Substituir todo o conteúdo de `prisma/schema.prisma`:

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─── Auth.js ──────────────────────────────────────────────────────────

model User {
  id            String    @id @default(cuid())
  name          String?
  email         String    @unique
  emailVerified DateTime?
  image         String?
  passwordHash  String?
  createdAt     DateTime  @default(now())

  accounts       AuthAccount[]
  sessions       Session[]
  profile        UserProfile?
  bankAccounts   Account[]
  creditCards    CreditCard[]
  categories     Category[]
  transactions   Transaction[]
  installments   Installment[]
  budgets        Budget[]
  goals          Goal[]
  categoryRules  CategoryRule[]
  imports        Import[]
}

/// Conta de provedor OAuth. Nome distinto de `Account` (conta bancária)
/// para evitar a colisão de significado que o Auth.js introduz por padrão.
model AuthAccount {
  id                String  @id @default(cuid())
  userId            String
  type              String
  provider          String
  providerAccountId String
  refresh_token     String?
  access_token      String?
  expires_at        Int?
  token_type        String?
  scope             String?
  id_token          String?
  session_state     String?

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
  @@index([userId])
}

model Session {
  id           String   @id @default(cuid())
  sessionToken String   @unique
  userId       String
  expires      DateTime

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
}

model VerificationToken {
  identifier String
  token      String   @unique
  expires    DateTime

  @@unique([identifier, token])
}

// ─── Perfil e onboarding ──────────────────────────────────────────────

enum Objetivo {
  ECONOMIZAR
  ORGANIZAR
  DIVIDAS
  INVESTIR
  CARTOES
}

model UserProfile {
  id                  String    @id @default(cuid())
  userId              String    @unique
  nome                String
  pais                String
  moedaBase           Currency
  objetivo            Objetivo
  recebeSalarioFixo   Boolean   @default(false)
  salarioAproximado   Int?      // centavos
  diaPagamento        String?   // "Dia 5", "Último dia útil"
  onboardingConcluido Boolean   @default(false)
  criadoEm            DateTime  @default(now())
  atualizadoEm        DateTime  @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
}

// ─── Domínio financeiro ───────────────────────────────────────────────

enum Currency {
  BRL
  USD
  EUR
  GBP
}

enum TipoConta {
  CORRENTE
  POUPANCA
  INVESTIMENTO
  CARTEIRA
}

enum TipoTransacao {
  RECEITA
  DESPESA
  TRANSFERENCIA
}

enum StatusTransacao {
  CONFIRMADA
  PENDENTE_REVISAO
}

enum OrigemTransacao {
  MANUAL
  IMPORTADA
}

enum StatusImport {
  PROCESSANDO
  AGUARDANDO_REVISAO
  CONCLUIDA
  FALHOU
}

model Account {
  id           String    @id @default(cuid())
  userId       String
  nome         String
  instituicao  String?
  tipo         TipoConta
  moeda        Currency
  saldoAtual   Int       @default(0) // centavos
  arquivada    Boolean   @default(false)
  criadoEm     DateTime  @default(now())

  user         User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  creditCards  CreditCard[]
  transactions Transaction[]

  @@index([userId])
}

model CreditCard {
  id             String   @id @default(cuid())
  userId         String
  accountId      String
  nome           String
  bandeira       String?
  limite         Int      // centavos
  diaFechamento  Int      // 1–31
  diaVencimento  Int      // 1–31
  arquivado      Boolean  @default(false)
  criadoEm       DateTime @default(now())

  user         User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  account      Account       @relation(fields: [accountId], references: [id], onDelete: Cascade)
  transactions Transaction[]
  installments Installment[]

  @@index([userId])
  @@index([accountId])
}

model Category {
  id       String        @id @default(cuid())
  userId   String
  nome     String
  icone    String
  cor      String
  tipo     TipoTransacao
  parentId String?

  user         User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  parent       Category?      @relation("Subcategorias", fields: [parentId], references: [id], onDelete: SetNull)
  children     Category[]     @relation("Subcategorias")
  transactions Transaction[]
  budgets      Budget[]
  rules        CategoryRule[]

  @@index([userId])
  @@index([parentId])
}

model Transaction {
  id            String          @id @default(cuid())
  userId        String
  data          DateTime
  valor         Int             // centavos, sempre positivo. O sinal vem do tipo.
  descricao     String
  tipo          TipoTransacao
  status        StatusTransacao @default(CONFIRMADA)
  origem        OrigemTransacao @default(MANUAL)
  accountId     String?
  creditCardId  String?
  categoryId    String?
  installmentId String?
  importId      String?
  /// Une as duas pontas de uma transferência. Ver decisão 5 da spec.
  transferId    String?
  criadoEm      DateTime        @default(now())

  user        User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  account     Account?     @relation(fields: [accountId], references: [id], onDelete: Cascade)
  creditCard  CreditCard?  @relation(fields: [creditCardId], references: [id], onDelete: Cascade)
  category    Category?    @relation(fields: [categoryId], references: [id], onDelete: SetNull)
  installment Installment? @relation(fields: [installmentId], references: [id], onDelete: Cascade)
  import      Import?      @relation(fields: [importId], references: [id], onDelete: SetNull)

  @@index([userId, data])
  @@index([accountId])
  @@index([creditCardId])
  @@index([categoryId])
  @@index([transferId])
}

model Installment {
  id             String   @id @default(cuid())
  userId         String
  creditCardId   String
  descricao      String
  valorTotal     Int      // centavos
  numeroParcelas Int
  primeiraData   DateTime
  criadoEm       DateTime @default(now())

  user         User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  creditCard   CreditCard    @relation(fields: [creditCardId], references: [id], onDelete: Cascade)
  transactions Transaction[]

  @@index([userId])
  @@index([creditCardId])
}

model Budget {
  id            String   @id @default(cuid())
  userId        String
  categoryId    String
  valorMensal   Int      // centavos
  mesReferencia DateTime // primeiro dia do mês

  user     User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  category Category @relation(fields: [categoryId], references: [id], onDelete: Cascade)

  @@unique([userId, categoryId, mesReferencia])
  @@index([userId])
}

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

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
}

model CategoryRule {
  id              String   @id @default(cuid())
  userId          String
  padraoDescricao String
  categoryId      String
  ativa           Boolean  @default(true)
  criadoEm        DateTime @default(now())

  user     User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  category Category @relation(fields: [categoryId], references: [id], onDelete: Cascade)

  @@index([userId])
}

model Import {
  id              String       @id @default(cuid())
  userId          String
  nomeArquivo     String
  formato         String       // "csv" | "ofx" | "pdf"
  status          StatusImport @default(PROCESSANDO)
  totalLinhas     Int          @default(0)
  totalImportadas Int          @default(0)
  totalRevisao    Int          @default(0)
  erro            String?
  criadoEm        DateTime     @default(now())

  user         User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  transactions Transaction[]

  @@index([userId])
}
```

- [ ] **Step 3: Criar a migration**

Run: `npx prisma migrate dev --name schema_inicial`
Expected: migration criada em `prisma/migrations/` e aplicada sem erro. Se o banco não estiver de pé, rodar `docker compose up -d` antes.

- [ ] **Step 4: Adicionar a constraint de conta-ou-cartão**

O Prisma não expressa `CHECK`. Criar a migration manualmente:

```bash
npx prisma migrate dev --create-only --name check_conta_ou_cartao
```

Editar o arquivo SQL gerado, substituindo seu conteúdo por:

```sql
-- Uma transação pertence a uma conta OU a um cartão, nunca aos dois,
-- e nunca a nenhum dos dois.
ALTER TABLE "Transaction"
  ADD CONSTRAINT "transaction_conta_xor_cartao"
  CHECK (
    ("accountId" IS NOT NULL AND "creditCardId" IS NULL)
    OR
    ("accountId" IS NULL AND "creditCardId" IS NOT NULL)
  );
```

- [ ] **Step 5: Aplicar a migration**

Run: `npx prisma migrate dev`
Expected: migration aplicada.

- [ ] **Step 6: Verificar que a constraint funciona**

Criar o arquivo temporário `/tmp/testa-constraint.sql`:

```sql
INSERT INTO "Transaction" (id, "userId", data, valor, descricao, tipo)
VALUES ('tmp1', 'tmp1', NOW(), 100, 'teste', 'DESPESA');
```

Run: `npx prisma db execute --file /tmp/testa-constraint.sql --schema prisma/schema.prisma`
Expected: **erro** de violação da constraint `transaction_conta_xor_cartao`. O erro é o resultado desejado — a transação não referencia conta nem cartão, e o banco precisa recusá-la. Se o insert passar, a constraint não foi aplicada; volte ao Step 5.

Apagar o arquivo depois: `rm /tmp/testa-constraint.sql`

- [ ] **Step 7: Criar o cliente singleton**

Criar `lib/db/client.ts`:

```ts
import { PrismaClient } from '@prisma/client'

/**
 * O hot reload do Next em desenvolvimento reexecuta este módulo a cada
 * mudança. Sem o cache global, cada reload abriria uma nova pool de
 * conexões até o Postgres recusar novas.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}
```

- [ ] **Step 8: Criar `lib/finance/types.ts`**

```ts
import type { Currency } from './money'

export type { Currency }

export const MOEDAS: ReadonlyArray<{ code: Currency; symbol: string }> = [
  { code: 'BRL', symbol: 'R$' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
]

export const PAISES: ReadonlyArray<{
  code: string
  flag: string
  label: string
  currency: Currency
}> = [
  { code: 'BR', flag: '🇧🇷', label: 'Brasil', currency: 'BRL' },
  { code: 'PT', flag: '🇵🇹', label: 'Portugal', currency: 'EUR' },
  { code: 'US', flag: '🇺🇸', label: 'Estados Unidos', currency: 'USD' },
  { code: 'OTHER', flag: '🌍', label: 'Outro país', currency: 'USD' },
]

export const DIAS_PAGAMENTO = [
  'Dia 1', 'Dia 5', 'Dia 10', 'Dia 15', 'Dia 20', 'Último dia útil',
] as const

export const OBJETIVOS = [
  { id: 'ECONOMIZAR', label: 'Economizar' },
  { id: 'ORGANIZAR', label: 'Organizar meus gastos' },
  { id: 'DIVIDAS', label: 'Sair das dívidas' },
  { id: 'INVESTIR', label: 'Investir' },
  { id: 'CARTOES', label: 'Controlar cartões' },
] as const
```

Os valores vêm literalmente das constantes `COUNTRIES`, `CURRENCIES`, `GOALS` e `PAYDAYS` de `Primeiro Acesso.dc.html`.

- [ ] **Step 9: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 10: Commit**

```bash
git add prisma lib/db lib/finance/types.ts package.json package-lock.json
git commit -m "feat: adiciona schema do domínio financeiro"
```

---

## Task 4: Tokens de design e tema claro/escuro

Os valores abaixo são os tokens reais do `Design System.dc.html`. Copie-os exatamente — não aproxime cores.

**Files:**
- Create: `app/globals.css`, `components/ui/ThemeProvider.tsx`, `components/ui/ThemeToggle.tsx`, `lib/utils/cn.ts`
- Modify: `app/layout.tsx`
- Test: `components/ui/ThemeProvider.test.tsx`

**Interfaces:**
- Consumes: nada
- Produces: `<ThemeProvider>`, `useTheme(): { theme, toggleTheme }`, `cn(...)`, tokens de tema do Tailwind

**Como a troca de tema funciona aqui:** os tokens são declarados uma vez em `@theme`, gerando utilitários (`bg-canvas`, `text-ink`, `shadow-card`). Esses utilitários compilam para `var(--color-canvas)` etc. O bloco `[data-theme='dark']` reatribui **as mesmas variáveis** — então a troca acontece sozinha, e nenhum componente precisa escrever `dark:`.

- [ ] **Step 1: Escrever `app/globals.css`**

Substituir todo o conteúdo gerado pelo `create-next-app`:

```css
@import 'tailwindcss';
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

@theme {
  --font-sans: 'Inter', system-ui, sans-serif;

  /* Superfícies e texto — valores do tema claro. */
  --color-canvas: oklch(97.6% 0.005 250);
  --color-surface: oklch(100% 0 0);
  --color-surface-side: oklch(100% 0 0);
  --color-ink: oklch(20% 0.02 260);
  --color-ink-strong: oklch(14% 0.02 260);
  --color-ink-soft: oklch(48% 0.015 260);
  --color-ink-faint: oklch(46% 0.015 260);
  --color-line: oklch(93% 0.005 250);
  --color-line-side: oklch(92% 0.006 250);
  --color-field: oklch(97.5% 0.004 250);
  --color-field-line: oklch(90% 0.006 260);

  /* Marca e semântica. */
  --color-accent: oklch(56% 0.16 275);
  --color-accent-hover: oklch(48% 0.17 275);
  --color-accent-soft: oklch(56% 0.16 275 / 8%);
  --color-success: oklch(60% 0.13 155);
  --color-danger: oklch(58% 0.16 25);
  --color-warning: oklch(50% 0.13 70);

  --color-tab-idle: oklch(96% 0.008 260);
  --color-tab-idle-ink: oklch(42% 0.02 260);

  --shadow-card: 0 1px 1px rgba(16,24,40,0.03), 0 4px 10px -4px rgba(16,24,40,0.06), 0 16px 32px -12px rgba(16,24,40,0.06);
  --shadow-hero: 0 1px 1px rgba(16,24,40,0.03), 0 4px 12px -4px rgba(16,24,40,0.07), 0 18px 36px -14px rgba(16,24,40,0.07);
  --shadow-accent: 0 1px 2px rgba(16,24,40,0.05), 0 6px 16px -4px oklch(56% 0.16 275 / 32%);

  --radius-nav: 9px;
  --radius-control: 10px;
  --radius-card: 14px;
  --radius-hero: 20px;

  --animate-fade-up: fadeUp .5s ease both;
  --animate-float-slow: floatSlow 4s ease-in-out infinite;
  --animate-pop-in: popIn .4s cubic-bezier(.2, 1.4, .4, 1) both;
}

/* Reatribui os mesmos tokens. Os utilitários já apontam para estas
   variáveis, então todo o produto troca de tema sem variante `dark:`. */
[data-theme='dark'] {
  --color-canvas: oklch(19% 0.014 262);
  --color-surface: oklch(22.5% 0.014 262);
  --color-surface-side: oklch(15.5% 0.014 262);
  --color-ink: oklch(95% 0.004 262);
  --color-ink-strong: oklch(96% 0.004 262);
  --color-ink-soft: oklch(66% 0.014 262);
  --color-ink-faint: oklch(64% 0.014 262);
  --color-line: oklch(30% 0.016 262);
  --color-line-side: oklch(27% 0.016 262);
  --color-field: oklch(23% 0.014 262);
  --color-field-line: oklch(31% 0.016 262);

  --color-accent: oklch(66% 0.17 275);
  --color-accent-hover: oklch(70% 0.17 275);
  --color-accent-soft: oklch(66% 0.17 275 / 14%);
  --color-success: oklch(68% 0.15 155);
  --color-danger: oklch(66% 0.18 25);
  --color-warning: oklch(80% 0.13 70);

  --color-tab-idle: oklch(28% 0.016 262);
  --color-tab-idle-ink: oklch(72% 0.012 262);

  --shadow-card: 0 1px 0 0 oklch(100% 0 0 / 6%) inset, 0 3px 8px -3px rgba(0,0,0,0.4), 0 20px 40px -16px rgba(0,0,0,0.55);
  --shadow-hero: 0 1px 0 0 oklch(100% 0 0 / 6%) inset, 0 4px 10px -3px rgba(0,0,0,0.45), 0 24px 48px -18px rgba(0,0,0,0.6);
  --shadow-accent: 0 1px 2px rgba(0,0,0,0.3), 0 6px 18px -4px oklch(60% 0.19 275 / 40%);
}

@keyframes fadeUp {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes floatSlow {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}
@keyframes popIn {
  from { opacity: 0; transform: scale(0.85); }
  to { opacity: 1; transform: scale(1); }
}

@layer base {
  body {
    background: var(--color-canvas);
    color: var(--color-ink);
    font-family: var(--font-sans);
    -webkit-font-smoothing: antialiased;
    transition: background .2s ease, color .2s ease;
  }

  a { color: var(--color-accent); text-decoration: none; }
  a:hover { color: var(--color-accent-hover); }

  ::-webkit-scrollbar { width: 8px; height: 8px; }
  ::-webkit-scrollbar-thumb {
    background: oklch(60% 0.01 260 / 45%);
    border-radius: 8px;
  }
  ::-webkit-scrollbar-track { background: transparent; }
}

@utility gradiente-marca {
  background-image: linear-gradient(155deg, oklch(56% 0.16 275), oklch(60% 0.13 155));
}

/* Fundo das telas de entrada — dois brilhos radiais sobre o canvas. */
@utility fundo-aurora {
  background-image:
    radial-gradient(1200px 600px at 15% -10%, oklch(56% 0.16 275 / 7%), transparent),
    radial-gradient(1000px 500px at 100% 10%, oklch(60% 0.13 155 / 5%), transparent);
}
```

A marca usa um gradiente fixo nos dois temas — por isso `gradiente-marca` não entra em `@theme`.

- [ ] **Step 2: Criar `lib/utils/cn.ts`**

```ts
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Junta classes condicionais e resolve conflitos do Tailwind — a última
 * classe do mesmo grupo vence, o que faz `className` de fora sobrescrever
 * o padrão do componente.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
```

- [ ] **Step 3: Escrever o teste do ThemeProvider**

Criar `components/ui/ThemeProvider.test.tsx`:

```tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { ThemeProvider, useTheme } from './ThemeProvider'

function Sonda() {
  const { theme, toggleTheme } = useTheme()
  return (
    <button onClick={toggleTheme} data-testid="sonda">
      {theme}
    </button>
  )
}

describe('ThemeProvider', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('começa no tema claro por padrão', () => {
    render(<ThemeProvider><Sonda /></ThemeProvider>)
    expect(screen.getByTestId('sonda')).toHaveTextContent('light')
  })

  it('alterna para escuro e marca o elemento raiz', () => {
    render(<ThemeProvider><Sonda /></ThemeProvider>)
    act(() => { screen.getByTestId('sonda').click() })

    expect(screen.getByTestId('sonda')).toHaveTextContent('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('persiste a escolha entre montagens', () => {
    const { unmount } = render(<ThemeProvider><Sonda /></ThemeProvider>)
    act(() => { screen.getByTestId('sonda').click() })
    unmount()

    render(<ThemeProvider><Sonda /></ThemeProvider>)
    expect(screen.getByTestId('sonda')).toHaveTextContent('dark')
  })
})
```

- [ ] **Step 4: Rodar o teste para confirmar que falha**

Run: `npm test -- ThemeProvider`
Expected: FAIL — "Failed to resolve import './ThemeProvider'"

- [ ] **Step 5: Implementar `components/ui/ThemeProvider.tsx`**

```tsx
'use client'

import { createContext, useContext, useEffect, useState } from 'react'

type Theme = 'light' | 'dark'

const STORAGE_KEY = 'echo-theme'

const ThemeContext = createContext<{
  theme: Theme
  toggleTheme: () => void
} | null>(null)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light')

  // Lê a preferência salva só depois da montagem: no servidor não existe
  // localStorage, e ler durante o render causaria divergência de hidratação.
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') setTheme(saved)
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem(STORAGE_KEY, theme)
  }, [theme])

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'))

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme precisa estar dentro de <ThemeProvider>')
  }
  return context
}
```

- [ ] **Step 6: Rodar o teste**

Run: `npm test -- ThemeProvider`
Expected: PASS — 3 testes passando.

- [ ] **Step 7: Criar `components/ui/ThemeToggle.tsx`**

```tsx
'use client'

import { useTheme } from './ThemeProvider'
import { cn } from '@/lib/utils/cn'

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  const isDark = theme === 'dark'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
      className="flex h-8 w-16 cursor-pointer items-center rounded-full border border-line bg-tab-idle p-[3px] transition-colors"
    >
      <span
        className={cn(
          'size-6 rounded-full bg-surface shadow-card transition-transform',
          isDark && 'translate-x-8',
        )}
      />
    </button>
  )
}
```

- [ ] **Step 8: Atualizar `app/layout.tsx`**

```tsx
import type { Metadata } from 'next'
import { ThemeProvider } from '@/components/ui/ThemeProvider'
import './globals.css'

export const metadata: Metadata = {
  title: 'Echo — seu copiloto financeiro',
  description: 'Entenda seu dinheiro, antecipe o que vem e decida melhor.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  )
}
```

`suppressHydrationWarning` é necessário porque o `data-theme` é aplicado no cliente após a montagem.

- [ ] **Step 9: Verificar que os utilitários de tema existem**

Criar temporariamente em `app/page.tsx`:

```tsx
export default function Home() {
  return <div className="bg-surface text-ink shadow-card rounded-card p-4">Teste de tokens</div>
}
```

Run: `npm run dev` e abrir `http://localhost:3000`
Expected: o bloco aparece com fundo de card, sombra e canto arredondado. Se as classes não tiverem efeito, o `@theme` não foi lido — confira que `app/globals.css` está importado em `app/layout.tsx` e que o PostCSS usa `@tailwindcss/postcss`.

Reverter `app/page.tsx` ao conteúdo original depois de verificar.

- [ ] **Step 10: Commit**

```bash
git add app/globals.css app/layout.tsx components/ui lib/utils
git commit -m "feat: adiciona tokens de design e alternância de tema"
```

---

## Task 5: Primitivos de UI

**Files:**
- Create: `components/ui/Button.tsx`, `components/ui/Input.tsx`, `components/ui/Card.tsx`
- Test: `components/ui/Button.test.tsx`

**Interfaces:**
- Consumes: tokens de tema da Task 4, `cn` de `lib/utils/cn.ts`
- Produces:
  - `<Button variant="primary" | "secondary" | "ghost" fullWidth? disabled? />`
  - `<Input label? error? />` (encaminha ref, aceita props nativas de input)
  - `<Card>`, `<CardTitle>`, `<CardEyebrow>`

- [ ] **Step 1: Escrever o teste do Button**

Criar `components/ui/Button.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Button } from './Button'

describe('Button', () => {
  it('renderiza o texto', () => {
    render(<Button>Entrar</Button>)
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('dispara onClick', () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Clique</Button>)
    screen.getByRole('button').click()
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('não dispara onClick quando desabilitado', () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick} disabled>Clique</Button>)
    screen.getByRole('button').click()
    expect(onClick).not.toHaveBeenCalled()
  })

  it('tem type="button" por padrão para não submeter formulários sem querer', () => {
    render(<Button>Ação</Button>)
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button')
  })
})
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `npm test -- Button`
Expected: FAIL — módulo não encontrado.

- [ ] **Step 3: Criar `components/ui/Button.tsx`**

```tsx
'use client'

import { cn } from '@/lib/utils/cn'

type Variant = 'primary' | 'secondary' | 'ghost'

const VARIANTES: Record<Variant, string> = {
  primary:
    'bg-accent text-white shadow-accent hover:not-disabled:bg-accent-hover',
  secondary:
    'bg-surface text-ink border-field-line hover:not-disabled:border-accent',
  ghost: 'text-accent hover:not-disabled:bg-accent-soft',
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  fullWidth?: boolean
}

export function Button({
  variant = 'primary',
  fullWidth = false,
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-2',
        'rounded-control border border-transparent px-6 py-3',
        'text-sm font-semibold transition-all',
        'disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTES[variant],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    />
  )
}
```

`cn` resolve conflitos, então um `className` passado de fora sobrescreve o padrão da variante em vez de brigar com ele.

- [ ] **Step 4: Rodar o teste**

Run: `npm test -- Button`
Expected: PASS — 4 testes passando.

- [ ] **Step 5: Criar `components/ui/Input.tsx`**

```tsx
'use client'

import { forwardRef, useId } from 'react'
import { cn } from '@/lib/utils/cn'

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  function Input({ label, error, id, className, ...props }, ref) {
    const generatedId = useId()
    const inputId = id ?? generatedId
    const errorId = `${inputId}-erro`

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-medium text-ink-soft">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            'w-full rounded-control border border-field-line bg-field',
            'px-3.5 py-3 text-[13.5px] text-ink outline-none',
            'transition-colors placeholder:text-ink-faint',
            'focus:border-accent focus:outline-2 focus:outline-offset-1 focus:outline-accent-soft',
            error && 'border-danger',
            className,
          )}
          {...props}
        />
        {error && (
          <span id={errorId} role="alert" className="text-[11.5px] text-danger">
            {error}
          </span>
        )}
      </div>
    )
  },
)
```

- [ ] **Step 6: Criar `components/ui/Card.tsx`**

```tsx
import { cn } from '@/lib/utils/cn'

export function Card({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'rounded-card border border-line bg-surface p-5 shadow-card',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function CardEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[11px] font-semibold tracking-[0.09em] text-ink-faint uppercase">
      {children}
    </div>
  )
}

export function CardTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[14.5px] font-semibold tracking-[-0.005em] text-ink">
      {children}
    </div>
  )
}
```

- [ ] **Step 7: Verificar tipos e testes**

Run: `npm run typecheck && npm test`
Expected: sem erros de tipo, todos os testes passando.

- [ ] **Step 8: Commit**

```bash
git add components/ui
git commit -m "feat: adiciona primitivos de UI (Button, Input, Card)"
```

---

## Task 6: Autenticação com Auth.js

**Files:**
- Create: `lib/auth/config.ts`, `lib/auth/index.ts`, `app/api/auth/[...nextauth]/route.ts`, `middleware.ts`, `lib/db/profile.ts`
- Modify: `prisma/schema.prisma` (nenhuma alteração — modelos já existem)

**Interfaces:**
- Consumes: `prisma` de `lib/db/client.ts`; modelos `User`, `AuthAccount`, `Session`
- Produces:
  - `auth()` — lê a sessão em Server Components e Server Actions
  - `signIn(provider, options)`, `signOut()`
  - `getProfile(userId)` de `lib/db/profile.ts`

- [ ] **Step 1: Instalar dependências**

```bash
npm install next-auth@beta @auth/prisma-adapter bcryptjs zod
npm install -D @types/bcryptjs
```

- [ ] **Step 2: Gerar o `AUTH_SECRET`**

```bash
npx auth secret
```

Isso cria/atualiza `.env` com `AUTH_SECRET`. Confirme que `.env` continua ignorado pelo git.

- [ ] **Step 3: Criar `lib/auth/config.ts`**

O `PrismaAdapter` assume que o modelo OAuth se chama `Account`. No nosso domínio esse nome já significa conta bancária, então o modelo é `AuthAccount` e os três métodos que tocam nele são sobrescritos abaixo.

```ts
import type { NextAuthConfig } from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import Google from 'next-auth/providers/google'
import { PrismaAdapter } from '@auth/prisma-adapter'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@/lib/db/client'

const credenciaisSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
})

export const authConfig: NextAuthConfig = {
  adapter: {
    ...PrismaAdapter(prisma),
    async linkAccount(account) {
      await prisma.authAccount.create({ data: account as never })
    },
    async unlinkAccount({ provider, providerAccountId }) {
      await prisma.authAccount.delete({
        where: { provider_providerAccountId: { provider, providerAccountId } },
      })
    },
    async getUserByAccount({ provider, providerAccountId }) {
      const encontrado = await prisma.authAccount.findUnique({
        where: { provider_providerAccountId: { provider, providerAccountId } },
        select: { user: true },
      })
      return encontrado?.user ?? null
    },
  },
  session: { strategy: 'jwt' },
  pages: { signIn: '/login' },
  providers: [
    Google,
    Credentials({
      credentials: {
        email: { label: 'E-mail', type: 'email' },
        password: { label: 'Senha', type: 'password' },
      },
      async authorize(credentials) {
        const parsed = credenciaisSchema.safeParse(credentials)
        if (!parsed.success) return null

        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email },
        })
        // Usuário que se cadastrou via OAuth não tem passwordHash.
        if (!user?.passwordHash) return null

        const senhaConfere = await bcrypt.compare(
          parsed.data.password,
          user.passwordHash,
        )
        if (!senhaConfere) return null

        return { id: user.id, email: user.email, name: user.name }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) token.id = user.id
      return token
    },
    session({ session, token }) {
      if (token.id) session.user.id = token.id as string
      return session
    },
  },
}
```

- [ ] **Step 4: Verificar tipos**

Run: `npm run typecheck`
Expected: sem erros. Se o TypeScript reclamar da forma do adapter, confira que os três métodos sobrescritos vêm **depois** do spread `...PrismaAdapter(prisma)` — a ordem importa, é ela que faz a sobrescrita valer.

- [ ] **Step 5: Criar `lib/auth/index.ts`**

```ts
import NextAuth from 'next-auth'
import { authConfig } from './config'

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig)
```

- [ ] **Step 6: Criar a rota da API**

Criar `app/api/auth/[...nextauth]/route.ts`:

```ts
export { GET, POST } from '@/lib/auth'
```

- [ ] **Step 7: Criar `lib/db/profile.ts`**

```ts
import { prisma } from './client'

export function getProfile(userId: string) {
  return prisma.userProfile.findUnique({ where: { userId } })
}

export async function onboardingConcluido(userId: string): Promise<boolean> {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { onboardingConcluido: true },
  })
  return profile?.onboardingConcluido ?? false
}
```

- [ ] **Step 8: Criar `middleware.ts`**

```ts
import { auth } from '@/lib/auth'

/**
 * Protege as rotas do app. A checagem de onboarding concluído acontece no
 * layout de `(app)`, não aqui — o middleware roda no edge, sem acesso ao
 * Prisma.
 */
export default auth((req) => {
  const logado = Boolean(req.auth)
  const { pathname } = req.nextUrl

  const rotaPublica = pathname === '/login' || pathname.startsWith('/api/auth')

  if (!logado && !rotaPublica) {
    return Response.redirect(new URL('/login', req.nextUrl))
  }
  if (logado && pathname === '/login') {
    return Response.redirect(new URL('/dashboard', req.nextUrl))
  }
})

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)'],
}
```

- [ ] **Step 9: Verificar que a aplicação sobe**

Run: `npm run dev` e abrir `http://localhost:3000`
Expected: redireciona para `/login` (que ainda dá 404 — a tela vem na Task 7). O redirecionamento é a prova de que o middleware funciona.

- [ ] **Step 10: Commit**

```bash
git add lib/auth lib/db app/api middleware.ts prisma package.json package-lock.json
git commit -m "feat: adiciona autenticação com Auth.js"
```

---

## Task 7: Telas de login e cadastro

Referência visual: `Primeiro Acesso.dc.html`, tela `SCREEN 1: LOGIN / CADASTRO`. Textos copiados literalmente.

**Files:**
- Create: `app/(auth)/login/page.tsx`, `app/(auth)/login/LoginForm.tsx`, `app/(auth)/actions.ts`
- Test: `app/(auth)/actions.test.ts`

**Interfaces:**
- Consumes: `Button`, `Input`, `signIn` de `lib/auth`, `prisma`
- Produces: `cadastrar(formData): Promise<{ ok: true } | { ok: false; error: string }>`

- [ ] **Step 1: Escrever o teste da Server Action de cadastro**

Criar `app/(auth)/actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/client', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}))

vi.mock('@/lib/auth', () => ({ signIn: vi.fn() }))

import { prisma } from '@/lib/db/client'
import { cadastrar } from './actions'

function form(email: string, password: string) {
  const fd = new FormData()
  fd.set('email', email)
  fd.set('password', password)
  return fd
}

describe('cadastrar', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('rejeita e-mail inválido', async () => {
    const resultado = await cadastrar(form('nao-e-email', 'senha12345'))
    expect(resultado).toEqual({ ok: false, error: 'E-mail inválido.' })
  })

  it('rejeita senha com menos de 8 caracteres', async () => {
    const resultado = await cadastrar(form('a@b.com', 'curta'))
    expect(resultado).toEqual({
      ok: false,
      error: 'A senha precisa ter ao menos 8 caracteres.',
    })
  })

  it('rejeita e-mail já cadastrado', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'u1' } as never)

    const resultado = await cadastrar(form('a@b.com', 'senha12345'))
    expect(resultado).toEqual({
      ok: false,
      error: 'Este e-mail já está cadastrado.',
    })
    expect(prisma.user.create).not.toHaveBeenCalled()
  })

  it('cria o usuário com a senha em hash, nunca em texto puro', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)
    vi.mocked(prisma.user.create).mockResolvedValue({ id: 'u1' } as never)

    const resultado = await cadastrar(form('a@b.com', 'senha12345'))

    expect(resultado).toEqual({ ok: true })
    const argumentos = vi.mocked(prisma.user.create).mock.calls[0][0]
    expect(argumentos.data.passwordHash).toBeTruthy()
    expect(argumentos.data.passwordHash).not.toBe('senha12345')
  })
})
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `npm test -- actions`
Expected: FAIL — módulo `./actions` não encontrado.

- [ ] **Step 3: Implementar `app/(auth)/actions.ts`**

```ts
'use server'

import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@/lib/db/client'

export type Resultado = { ok: true } | { ok: false; error: string }

const schema = z.object({
  email: z.string().email({ message: 'E-mail inválido.' }),
  password: z
    .string()
    .min(8, { message: 'A senha precisa ter ao menos 8 caracteres.' }),
})

export async function cadastrar(formData: FormData): Promise<Resultado> {
  const parsed = schema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message }
  }

  const { email, password } = parsed.data

  const existente = await prisma.user.findUnique({ where: { email } })
  if (existente) {
    return { ok: false, error: 'Este e-mail já está cadastrado.' }
  }

  await prisma.user.create({
    data: { email, passwordHash: await bcrypt.hash(password, 12) },
  })

  return { ok: true }
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm test -- actions`
Expected: PASS — 4 testes passando.

- [ ] **Step 5: Criar `app/(auth)/login/LoginForm.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { cn } from '@/lib/utils/cn'
import { cadastrar } from '../actions'

type Aba = 'login' | 'signup'

export function LoginForm() {
  const [aba, setAba] = useState<Aba>('login')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, startTransition] = useTransition()
  const router = useRouter()

  const isSignup = aba === 'signup'

  function trocarAba(nova: Aba) {
    setAba(nova)
    setErro(null)
  }

  async function onSubmit(formData: FormData) {
    setErro(null)

    if (isSignup) {
      const resultado = await cadastrar(formData)
      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
    }

    const login = await signIn('credentials', {
      email: formData.get('email'),
      password: formData.get('password'),
      redirect: false,
    })

    if (login?.error) {
      setErro('E-mail ou senha incorretos.')
      return
    }

    router.push(isSignup ? '/boas-vindas' : '/dashboard')
  }

  const classeAba = (ativa: boolean) =>
    cn(
      'flex-1 cursor-pointer rounded-lg py-[9px] text-center text-[13px] font-semibold transition-all',
      ativa ? 'bg-surface text-ink shadow-sm' : 'text-tab-idle-ink',
    )

  return (
    <div className="rounded-hero border border-line bg-surface px-8 py-9 shadow-hero">
      <div role="tablist" className="mb-6 flex rounded-[11px] bg-tab-idle p-1">
        <button
          type="button"
          role="tab"
          aria-selected={!isSignup}
          className={classeAba(!isSignup)}
          onClick={() => trocarAba('login')}
        >
          Entrar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isSignup}
          className={classeAba(isSignup)}
          onClick={() => trocarAba('signup')}
        >
          Criar conta
        </button>
      </div>

      <div className="mb-6 text-center">
        <div className="text-[19px] font-bold tracking-[-0.015em] text-ink-strong">
          {isSignup ? 'Criar sua conta' : 'Bem-vindo de volta'}
        </div>
        <div className="mt-1.5 text-[13px] text-ink-soft">
          {isSignup ? 'Leva menos de 1 minuto' : 'Continue de onde parou'}
        </div>
      </div>

      <div className="mb-5 flex flex-col gap-2.5">
        <Button
          variant="secondary"
          className="py-[11px] text-[13.5px]"
          onClick={() => signIn('google', { callbackUrl: '/dashboard' })}
        >
          Continuar com Google
        </Button>
        <Button
          variant="secondary"
          className="py-[11px] text-[13.5px]"
          disabled
          title="Em breve"
        >
          Continuar com Apple
        </Button>
      </div>

      <div className="mb-5 flex items-center gap-2.5">
        <span className="h-px flex-1 bg-line" />
        <span className="text-[11.5px] text-ink-faint">ou com e-mail</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <form action={(fd) => startTransition(() => { void onSubmit(fd) })}>
        <div className="flex flex-col gap-2.5">
          <Input
            type="email"
            name="email"
            placeholder="seu@email.com"
            autoComplete="email"
            required
          />
          <Input
            type="password"
            name="password"
            placeholder="Senha"
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            required
          />
        </div>

        {erro && (
          <div role="alert" className="mt-3 text-center text-[12.5px] text-danger">
            {erro}
          </div>
        )}

        <Button type="submit" fullWidth disabled={pendente} className="mt-4.5">
          {pendente ? 'Aguarde…' : isSignup ? 'Criar conta grátis' : 'Entrar'}
        </Button>
      </form>

      <p className="mt-4 text-center text-[11.5px] leading-relaxed text-ink-faint">
        Ao continuar, você concorda com nossos <a href="#">Termos</a> e{' '}
        <a href="#">Privacidade</a>.
      </p>
    </div>
  )
}
```

- [ ] **Step 6: Criar `app/(auth)/login/page.tsx`**

```tsx
import { LoginForm } from './LoginForm'

export default function LoginPage() {
  return (
    <div className="fundo-aurora flex min-h-screen items-center justify-center bg-canvas px-5 py-10">
      <div className="w-full max-w-100 animate-fade-up">
        <div className="mb-9 flex items-center justify-center gap-2.5">
          <div className="gradiente-marca flex size-[34px] shrink-0 items-center justify-center rounded-control">
            <svg width="17" height="17" viewBox="0 0 18 18" fill="none">
              <path
                d="M9 2L10.5 7.5L16 9L10.5 10.5L9 16L7.5 10.5L2 9L7.5 7.5L9 2Z"
                fill="white"
              />
            </svg>
          </div>
          <div className="text-base font-bold tracking-[-0.01em] text-ink-strong">
            copiloto
          </div>
        </div>
        <LoginForm />
      </div>
    </div>
  )
}
```

- [ ] **Step 7: Verificar manualmente**

Run: `npm run dev` e abrir `http://localhost:3000/login`
Expected: tela renderiza com as duas abas, e o toggle de tema (quando disponível) troca as cores sem nenhuma classe `dark:`. Criar uma conta com e-mail e senha redireciona para `/boas-vindas` (404 por enquanto — vem na Task 9).

- [ ] **Step 8: Commit**

```bash
git add "app/(auth)"
git commit -m "feat: adiciona telas de login e cadastro"
```

---

## Task 8: Máquina de passos do onboarding

Lógica pura antes da UI. A regra que importa: quem responde "não, é variável" pula os passos de valor e dia de pagamento — comportamento que existe no design (`selectSalary` avança 3 passos em vez de 1).

**Files:**
- Create: `lib/onboarding/steps.ts`
- Test: `lib/onboarding/steps.test.ts`

**Interfaces:**
- Consumes: nada
- Produces:
  - `type PassoOnboarding` (união de literais)
  - `type EstadoOnboarding`
  - `proximoPasso(passo, estado): PassoOnboarding`
  - `passoAnterior(passo, estado): PassoOnboarding`
  - `PASSOS: readonly PassoOnboarding[]`
  - `indiceDoPasso(passo): number`

- [ ] **Step 1: Escrever os testes**

Criar `lib/onboarding/steps.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import {
  proximoPasso,
  passoAnterior,
  indiceDoPasso,
  PASSOS,
  type EstadoOnboarding,
} from './steps'

const comSalario: EstadoOnboarding = { recebeSalarioFixo: true }
const semSalario: EstadoOnboarding = { recebeSalarioFixo: false }

describe('avanço com salário fixo', () => {
  it('percorre todos os passos em ordem', () => {
    expect(proximoPasso('nome', comSalario)).toBe('moeda')
    expect(proximoPasso('moeda', comSalario)).toBe('pais')
    expect(proximoPasso('pais', comSalario)).toBe('objetivo')
    expect(proximoPasso('objetivo', comSalario)).toBe('salario')
    expect(proximoPasso('salario', comSalario)).toBe('valor')
    expect(proximoPasso('valor', comSalario)).toBe('pagamento')
    expect(proximoPasso('pagamento', comSalario)).toBe('conectar')
    expect(proximoPasso('conectar', comSalario)).toBe('concluido')
  })
})

describe('avanço com renda variável', () => {
  it('pula valor e dia de pagamento', () => {
    expect(proximoPasso('salario', semSalario)).toBe('conectar')
  })
})

describe('retrocesso', () => {
  it('volta passo a passo com salário fixo', () => {
    expect(passoAnterior('conectar', comSalario)).toBe('pagamento')
    expect(passoAnterior('pagamento', comSalario)).toBe('valor')
    expect(passoAnterior('valor', comSalario)).toBe('salario')
  })

  it('volta de conectar direto para salário com renda variável', () => {
    expect(passoAnterior('conectar', semSalario)).toBe('salario')
  })

  it('mantém o primeiro passo ao tentar voltar dele', () => {
    expect(passoAnterior('nome', comSalario)).toBe('nome')
  })
})

describe('indicador de progresso', () => {
  it('numera os passos a partir de zero', () => {
    expect(indiceDoPasso('nome')).toBe(0)
    expect(indiceDoPasso('concluido')).toBe(PASSOS.length - 1)
  })

  it('tem 9 passos, como no design', () => {
    expect(PASSOS).toHaveLength(9)
  })
})

describe('ida e volta são simétricas', () => {
  it('voltar desfaz avançar, nos dois cenários de renda', () => {
    for (const estado of [comSalario, semSalario]) {
      for (const passo of PASSOS) {
        if (passo === 'concluido') continue
        // Pular passos invisíveis no cenário atual: proximoPasso/passoAnterior
        // não têm memória — só reconstroem o vizinho visível mais próximo, e
        // nunca devolvem um passo invisível como resultado. Testar a partir
        // de um passo que o próprio estado torna invisível (ex: 'valor' com
        // renda variável) testaria um domínio que o fluxo real nunca produz.
        if ((passo === 'valor' || passo === 'pagamento') && !estado.recebeSalarioFixo) continue
        const avancou = proximoPasso(passo, estado)
        expect(passoAnterior(avancou, estado)).toBe(passo)
      }
    }
  })
})
```

O último teste é o que realmente protege: se alguém mexer na regra de pulo e esquecer do retrocesso, ele quebra.

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `npm test -- steps`
Expected: FAIL — módulo `./steps` não encontrado.

- [ ] **Step 3: Implementar `lib/onboarding/steps.ts`**

```ts
export const PASSOS = [
  'nome',
  'moeda',
  'pais',
  'objetivo',
  'salario',
  'valor',
  'pagamento',
  'conectar',
  'concluido',
] as const

export type PassoOnboarding = (typeof PASSOS)[number]

export interface EstadoOnboarding {
  recebeSalarioFixo: boolean
}

/** Passos exibidos apenas para quem tem renda fixa mensal. */
const PASSOS_DE_SALARIO: ReadonlySet<PassoOnboarding> = new Set<PassoOnboarding>(
  ['valor', 'pagamento'],
)

function visivel(passo: PassoOnboarding, estado: EstadoOnboarding): boolean {
  return estado.recebeSalarioFixo || !PASSOS_DE_SALARIO.has(passo)
}

export function indiceDoPasso(passo: PassoOnboarding): number {
  return PASSOS.indexOf(passo)
}

export function proximoPasso(
  passo: PassoOnboarding,
  estado: EstadoOnboarding,
): PassoOnboarding {
  for (let i = indiceDoPasso(passo) + 1; i < PASSOS.length; i++) {
    if (visivel(PASSOS[i], estado)) return PASSOS[i]
  }
  return 'concluido'
}

export function passoAnterior(
  passo: PassoOnboarding,
  estado: EstadoOnboarding,
): PassoOnboarding {
  for (let i = indiceDoPasso(passo) - 1; i >= 0; i--) {
    if (visivel(PASSOS[i], estado)) return PASSOS[i]
  }
  return PASSOS[0]
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- steps`
Expected: PASS — todos passando, incluindo o de simetria.

- [ ] **Step 5: Commit**

```bash
git add lib/onboarding
git commit -m "feat: adiciona máquina de passos do onboarding"
```

---

## Task 9: Telas de boas-vindas e onboarding

Referência: `Primeiro Acesso.dc.html`, telas `SCREEN 2: BOAS-VINDAS` e `SCREEN 3: ONBOARDING`.

**Files:**
- Create: `app/(onboarding)/boas-vindas/page.tsx`, `app/(onboarding)/onboarding/page.tsx`, `app/(onboarding)/onboarding/OnboardingFlow.tsx`, `app/(onboarding)/actions.ts`
- Test: `app/(onboarding)/actions.test.ts`

**Interfaces:**
- Consumes: `PASSOS`, `proximoPasso`, `passoAnterior`, `indiceDoPasso`; `MOEDAS`, `PAISES`, `DIAS_PAGAMENTO`, `OBJETIVOS`; `parseMoney`; `auth`
- Produces: `salvarPerfil(dados): Promise<Resultado>`

- [ ] **Step 1: Escrever o teste da Server Action**

Criar `app/(onboarding)/actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/client', () => ({
  prisma: { userProfile: { upsert: vi.fn() } },
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { prisma } from '@/lib/db/client'
import { auth } from '@/lib/auth'
import { salvarPerfil } from './actions'

const dadosValidos = {
  nome: 'Rafael',
  pais: 'BR',
  moedaBase: 'BRL' as const,
  objetivo: 'ORGANIZAR' as const,
  recebeSalarioFixo: true,
  salarioAproximado: '5.000,00',
  diaPagamento: 'Dia 5',
}

describe('salvarPerfil', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never)
  })

  it('recusa usuário não autenticado', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const resultado = await salvarPerfil(dadosValidos)
    expect(resultado).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(prisma.userProfile.upsert).not.toHaveBeenCalled()
  })

  it('recusa nome vazio', async () => {
    const resultado = await salvarPerfil({ ...dadosValidos, nome: '  ' })
    expect(resultado.ok).toBe(false)
  })

  it('converte o salário para centavos', async () => {
    await salvarPerfil(dadosValidos)

    const args = vi.mocked(prisma.userProfile.upsert).mock.calls[0][0]
    expect(args.create.salarioAproximado).toBe(500000)
  })

  it('grava salário nulo quando a renda é variável', async () => {
    await salvarPerfil({
      ...dadosValidos,
      recebeSalarioFixo: false,
      salarioAproximado: '',
      diaPagamento: '',
    })

    const args = vi.mocked(prisma.userProfile.upsert).mock.calls[0][0]
    expect(args.create.salarioAproximado).toBeNull()
    expect(args.create.diaPagamento).toBeNull()
  })

  it('marca o onboarding como concluído', async () => {
    await salvarPerfil(dadosValidos)

    const args = vi.mocked(prisma.userProfile.upsert).mock.calls[0][0]
    expect(args.create.onboardingConcluido).toBe(true)
  })
})
```

- [ ] **Step 2: Rodar para confirmar que falha**

Run: `npm test -- "(onboarding)"`
Expected: FAIL — módulo `./actions` não encontrado.

- [ ] **Step 3: Implementar `app/(onboarding)/actions.ts`**

```ts
'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db/client'
import { auth } from '@/lib/auth'
import { parseMoney } from '@/lib/finance/money'

export type Resultado = { ok: true } | { ok: false; error: string }

const schema = z.object({
  nome: z.string().trim().min(1, { message: 'Informe seu nome.' }),
  pais: z.string().min(2),
  moedaBase: z.enum(['BRL', 'USD', 'EUR', 'GBP']),
  objetivo: z.enum(['ECONOMIZAR', 'ORGANIZAR', 'DIVIDAS', 'INVESTIR', 'CARTOES']),
  recebeSalarioFixo: z.boolean(),
  salarioAproximado: z.string(),
  diaPagamento: z.string(),
})

export type DadosOnboarding = z.infer<typeof schema>

export async function salvarPerfil(dados: DadosOnboarding): Promise<Resultado> {
  const sessao = await auth()
  if (!sessao?.user?.id) {
    return { ok: false, error: 'Sessão expirada.' }
  }

  const parsed = schema.safeParse(dados)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message }
  }

  const d = parsed.data

  // Renda variável não tem valor nem dia de pagamento — os passos foram
  // pulados, então qualquer valor que chegue aqui é resíduo de UI.
  const salario = d.recebeSalarioFixo
    ? parseMoney(d.salarioAproximado, d.moedaBase)
    : null
  const diaPagamento = d.recebeSalarioFixo ? d.diaPagamento || null : null

  const campos = {
    nome: d.nome.trim(),
    pais: d.pais,
    moedaBase: d.moedaBase,
    objetivo: d.objetivo,
    recebeSalarioFixo: d.recebeSalarioFixo,
    salarioAproximado: salario,
    diaPagamento,
    onboardingConcluido: true,
  }

  await prisma.userProfile.upsert({
    where: { userId: sessao.user.id },
    create: { userId: sessao.user.id, ...campos },
    update: campos,
  })

  revalidatePath('/dashboard')
  return { ok: true }
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm test -- "(onboarding)"`
Expected: PASS — 5 testes passando.

- [ ] **Step 5: Criar `app/(onboarding)/boas-vindas/page.tsx`**

Textos copiados do design (variante `tone: 'a'`, que é o padrão):

```tsx
import Link from 'next/link'

const PILARES = [
  { title: 'Prevê', sub: 'o que vem por aí' },
  { title: 'Decide', sub: 'com você, junto' },
  { title: 'Age', sub: 'quando importa' },
]

export default function BoasVindasPage() {
  return (
    <div className="fundo-aurora flex min-h-screen flex-col items-center justify-center bg-canvas px-6 py-10 text-center">
      <div className="gradiente-marca mb-8 flex size-16 animate-float-slow items-center justify-center rounded-hero shadow-[0_10px_30px_-8px_oklch(56%_0.16_275_/_45%)]">
        <svg width="30" height="30" viewBox="0 0 18 18" fill="none">
          <path
            d="M9 2L10.5 7.5L16 9L10.5 10.5L9 16L7.5 10.5L2 9L7.5 7.5L9 2Z"
            fill="white"
          />
        </svg>
      </div>

      <div className="max-w-[560px]">
        <h1 className="mb-4.5 text-[34px] leading-tight font-bold tracking-[-0.025em] text-ink-strong">
          Isto não é um app de controle de gastos.
        </h1>
        <p className="mx-auto max-w-120 text-base leading-relaxed text-ink-soft">
          É um copiloto financeiro: ele entende seu dinheiro, antecipa o que vem
          por aí e te ajuda a decidir o que fazer com ele — todos os dias.
        </p>
      </div>

      <div className="mt-9 flex flex-wrap justify-center gap-2.5">
        {PILARES.map((pilar) => (
          <div
            key={pilar.title}
            className="rounded-xl border border-line bg-surface px-4 py-3 text-left shadow-card"
          >
            <div className="text-[12.5px] font-semibold text-ink">{pilar.title}</div>
            <div className="text-[11px] text-ink-faint">{pilar.sub}</div>
          </div>
        ))}
      </div>

      <Link
        href="/onboarding"
        className="mt-10 rounded-[11px] bg-accent px-[30px] py-3.5 text-[14.5px] font-semibold text-white shadow-accent transition-all hover:bg-accent-hover hover:-translate-y-px"
      >
        Vamos te conhecer
      </Link>
      <div className="mt-3.5 text-[11.5px] text-ink-faint">
        Leva menos de 1 minuto
      </div>
    </div>
  )
}
```

- [ ] **Step 6: Criar `app/(onboarding)/onboarding/OnboardingFlow.tsx`**

As classes repetidas dos passos ficam em constantes no topo do arquivo — os mesmos estilos aparecem em sete passos, e repetir a string em cada um seria fonte de divergência.

```tsx
'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  proximoPasso, passoAnterior, indiceDoPasso, PASSOS,
  type PassoOnboarding,
} from '@/lib/onboarding/steps'
import { MOEDAS, PAISES, DIAS_PAGAMENTO, OBJETIVOS } from '@/lib/finance/types'
import type { Currency } from '@/lib/finance/money'
import { cn } from '@/lib/utils/cn'
import { salvarPerfil, type DadosOnboarding } from '../actions'

/** Mesma união que a Server Action valida — evita divergência entre os dois. */
type Objetivo = DadosOnboarding['objetivo']

const EYEBROW =
  'mb-3.5 text-[11px] font-semibold tracking-[0.08em] text-accent uppercase'
const PERGUNTA =
  'mb-9 text-[28px] font-bold tracking-[-0.02em] text-ink-strong'
const CAMPO_LINHA =
  'w-full border-0 border-b-2 border-field-line bg-transparent px-1 pt-2 pb-3.5 text-center text-[22px] font-semibold text-ink outline-none focus:border-accent'
const CTA =
  'mt-9 rounded-[11px] bg-accent px-8 py-3.5 text-sm font-semibold text-white shadow-accent transition-all hover:not-disabled:bg-accent-hover disabled:cursor-not-allowed disabled:bg-[oklch(80%_0.01_260)] disabled:shadow-none'
const OPCAO =
  'flex cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] border-line bg-surface px-4.5 py-3.5 text-left text-[13.5px] font-semibold text-ink transition-all hover:border-accent disabled:cursor-not-allowed disabled:opacity-50'
const OPCAO_SELECIONADA = 'border-accent bg-accent-soft'
const OPCAO_CENTRADA = 'min-w-21 justify-center'

interface Estado {
  nome: string
  moedaBase: Currency | null
  pais: string | null
  objetivo: Objetivo | null
  recebeSalarioFixo: boolean | null
  salarioAproximado: string
  diaPagamento: string
}

const INICIAL: Estado = {
  nome: '', moedaBase: null, pais: null, objetivo: null,
  recebeSalarioFixo: null, salarioAproximado: '', diaPagamento: '',
}

export function OnboardingFlow() {
  const [passo, setPasso] = useState<PassoOnboarding>('nome')
  const [estado, setEstado] = useState<Estado>(INICIAL)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, startTransition] = useTransition()
  const router = useRouter()

  const contexto = { recebeSalarioFixo: estado.recebeSalarioFixo ?? false }

  function avancar(de: PassoOnboarding = passo) {
    setPasso(proximoPasso(de, contexto))
  }

  function voltar() {
    setPasso(passoAnterior(passo, contexto))
  }

  /**
   * Seleções em grade avançam sozinhas após um instante — o atraso deixa o
   * usuário ver o que escolheu antes da tela trocar. Mesmo comportamento
   * do design.
   */
  function selecionarEAvancar(mudanca: Partial<Estado>) {
    setEstado((s) => ({ ...s, ...mudanca }))
    setTimeout(() => avancar(), 300)
  }

  function selecionarSalario(recebe: boolean) {
    setEstado((s) => ({ ...s, recebeSalarioFixo: recebe }))
    setTimeout(() => {
      setPasso(proximoPasso('salario', { recebeSalarioFixo: recebe }))
    }, 300)
  }

  function concluir() {
    setErro(null)
    startTransition(async () => {
      const resultado = await salvarPerfil({
        nome: estado.nome,
        pais: estado.pais ?? 'BR',
        moedaBase: estado.moedaBase ?? 'BRL',
        objetivo: estado.objetivo ?? 'ORGANIZAR',
        recebeSalarioFixo: estado.recebeSalarioFixo ?? false,
        salarioAproximado: estado.salarioAproximado,
        diaPagamento: estado.diaPagamento,
      })

      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
      setPasso('concluido')
    })
  }

  const simboloMoeda =
    MOEDAS.find((m) => m.code === estado.moedaBase)?.symbol ?? 'R$'

  return (
    <div className="relative flex min-h-screen flex-col items-center bg-canvas px-6 pt-[70px] pb-10">
      {passo !== 'concluido' && (
        <>
          <button
            type="button"
            onClick={voltar}
            className="absolute top-7 left-8 cursor-pointer text-[12.5px] font-medium text-ink-soft"
          >
            ← Voltar
          </button>
          <div
            role="progressbar"
            aria-valuenow={indiceDoPasso(passo) + 1}
            aria-valuemax={PASSOS.length}
            className="mb-14 flex gap-1.5"
          >
            {PASSOS.map((p, i) => (
              <span
                key={p}
                className={cn(
                  'h-1.5 w-1.5 rounded-full bg-field-line transition-all duration-300',
                  i <= indiceDoPasso(passo) && 'bg-accent',
                  i === indiceDoPasso(passo) && 'w-5.5',
                )}
              />
            ))}
          </div>
        </>
      )}

      <div className="w-full max-w-130 animate-fade-up text-center">
        {passo === 'nome' && (
          <>
            <div className={EYEBROW}>Vamos nos conhecer</div>
            <h1 className={PERGUNTA}>Como podemos te chamar?</h1>
            <input
              className={CAMPO_LINHA}
              placeholder="Seu nome"
              value={estado.nome}
              autoFocus
              onChange={(e) => setEstado((s) => ({ ...s, nome: e.target.value }))}
            />
            <button
              type="button"
              className={CTA}
              disabled={!estado.nome.trim()}
              onClick={() => avancar()}
            >
              Continuar
            </button>
          </>
        )}

        {passo === 'moeda' && (
          <>
            <div className={EYEBROW}>Moeda</div>
            <h1 className={PERGUNTA}>Em qual moeda você pensa seu dinheiro?</h1>
            <div className="flex flex-wrap justify-center gap-2.5">
              {MOEDAS.map((moeda) => (
                <button
                  key={moeda.code}
                  type="button"
                  className={cn(
                    OPCAO,
                    OPCAO_CENTRADA,
                    estado.moedaBase === moeda.code && OPCAO_SELECIONADA,
                  )}
                  onClick={() => selecionarEAvancar({ moedaBase: moeda.code })}
                >
                  {moeda.symbol} {moeda.code}
                </button>
              ))}
            </div>
          </>
        )}

        {passo === 'pais' && (
          <>
            <div className={EYEBROW}>Localização</div>
            <h1 className={PERGUNTA}>{estado.nome}, onde você mora?</h1>
            <div className="grid grid-cols-2 gap-2.5">
              {PAISES.map((pais) => (
                <button
                  key={pais.code}
                  type="button"
                  className={cn(
                    OPCAO,
                    estado.pais === pais.code && OPCAO_SELECIONADA,
                  )}
                  onClick={() => selecionarEAvancar({ pais: pais.code })}
                >
                  <span>{pais.flag}</span> {pais.label}
                </button>
              ))}
            </div>
          </>
        )}

        {passo === 'objetivo' && (
          <>
            <div className={EYEBROW}>Objetivo</div>
            <h1 className={PERGUNTA}>Qual é o seu maior objetivo agora?</h1>
            <div className="flex flex-col gap-2.5">
              {OBJETIVOS.map((objetivo) => (
                <button
                  key={objetivo.id}
                  type="button"
                  className={cn(
                    OPCAO,
                    estado.objetivo === objetivo.id && OPCAO_SELECIONADA,
                  )}
                  // `objetivo.id` já é da união correta: OBJETIVOS é `as const`
                  onClick={() => selecionarEAvancar({ objetivo: objetivo.id })}
                >
                  {objetivo.label}
                </button>
              ))}
            </div>
          </>
        )}

        {passo === 'salario' && (
          <>
            <div className={EYEBROW}>Renda</div>
            <h1 className={PERGUNTA}>Você recebe um salário mensal fixo?</h1>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                className={cn(
                  OPCAO,
                  OPCAO_CENTRADA,
                  estado.recebeSalarioFixo === true && OPCAO_SELECIONADA,
                )}
                onClick={() => selecionarSalario(true)}
              >
                Sim
              </button>
              <button
                type="button"
                className={cn(
                  OPCAO,
                  OPCAO_CENTRADA,
                  estado.recebeSalarioFixo === false && OPCAO_SELECIONADA,
                )}
                onClick={() => selecionarSalario(false)}
              >
                Não, é variável
              </button>
            </div>
          </>
        )}

        {passo === 'valor' && (
          <>
            <div className={EYEBROW}>Renda</div>
            <h1 className={PERGUNTA}>Qual o valor aproximado do seu salário?</h1>
            <div className="flex items-baseline justify-center gap-2">
              <span className="text-[22px] font-semibold text-ink-soft">
                {simboloMoeda}
              </span>
              <input
                className={cn(CAMPO_LINHA, 'w-55')}
                placeholder="0,00"
                inputMode="decimal"
                value={estado.salarioAproximado}
                autoFocus
                onChange={(e) =>
                  setEstado((s) => ({ ...s, salarioAproximado: e.target.value }))
                }
              />
            </div>
            <div className="mt-2.5 text-[11.5px] text-ink-faint">
              Uma estimativa já ajuda — dá pra ajustar depois
            </div>
            <button
              type="button"
              className={CTA}
              disabled={!estado.salarioAproximado.trim()}
              onClick={() => avancar()}
            >
              Continuar
            </button>
          </>
        )}

        {passo === 'pagamento' && (
          <>
            <div className={EYEBROW}>Renda</div>
            <h1 className={PERGUNTA}>Qual dia você costuma receber?</h1>
            <div className="flex flex-wrap justify-center gap-2.5">
              {DIAS_PAGAMENTO.map((dia) => (
                <button
                  key={dia}
                  type="button"
                  className={cn(
                    OPCAO,
                    OPCAO_CENTRADA,
                    estado.diaPagamento === dia && OPCAO_SELECIONADA,
                  )}
                  onClick={() => selecionarEAvancar({ diaPagamento: dia })}
                >
                  {dia}
                </button>
              ))}
            </div>
          </>
        )}

        {passo === 'conectar' && (
          <>
            <div className={EYEBROW}>Quase lá</div>
            <h1 className={PERGUNTA}>Quer conectar seus bancos agora?</h1>
            <div className="flex flex-col gap-2.5">
              <button type="button" className={OPCAO} disabled title="Em breve">
                Conectar bancos — em breve
              </button>
              <button
                type="button"
                className={OPCAO}
                onClick={concluir}
                disabled={pendente}
              >
                {pendente ? 'Salvando…' : 'Prefiro fazer isso depois'}
              </button>
            </div>
            {erro && (
              <div role="alert" className="mt-3.5 text-[11.5px] text-danger">
                {erro}
              </div>
            )}
          </>
        )}

        {passo === 'concluido' && (
          <>
            <div className="mx-auto mb-7 flex size-16 animate-pop-in items-center justify-center rounded-hero bg-[oklch(60%_0.13_155_/_14%)]">
              <svg width="30" height="30" viewBox="0 0 18 18" fill="none">
                <path
                  d="M4 9.5L7.2 12.7L14.5 5"
                  stroke="oklch(45% 0.14 155)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h1 className={PERGUNTA}>Prontinho, {estado.nome}.</h1>
            <p className="mx-auto max-w-105 text-[14.5px] leading-relaxed text-ink-soft">
              Seu Echo já sabe o essencial sobre você. Quando quiser, é só
              conectar suas contas nas configurações para liberar todo o
              potencial dele.
            </p>
            <button
              type="button"
              className={CTA}
              onClick={() => router.push('/dashboard')}
            >
              Ir para o Dashboard
            </button>
          </>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 7: Criar `app/(onboarding)/onboarding/page.tsx`**

```tsx
import { OnboardingFlow } from './OnboardingFlow'

export default function OnboardingPage() {
  return <OnboardingFlow />
}
```

- [ ] **Step 8: Verificar tipos e rodar a suíte**

Run: `npm run typecheck && npm test`
Expected: sem erros de tipo, todos os testes passando.

- [ ] **Step 9: Commit**

```bash
git add "app/(onboarding)"
git commit -m "feat: adiciona boas-vindas e fluxo de onboarding"
```

---

## Task 10: Shell autenticado

Referência: `Dashboard v2.dc.html`, sidebar e estado "Esta área está em construção".

**Files:**
- Create: `app/(app)/layout.tsx`, `components/layout/Sidebar.tsx`, `components/layout/EmConstrucao.tsx`
- Create: `app/(app)/dashboard/page.tsx` e os placeholders de `transacoes`, `contas`, `cartoes`, `metas`, `relatorios`, `importacoes`, `norte`, `configuracoes`

**Interfaces:**
- Consumes: `auth`, `onboardingConcluido` de `lib/db/profile.ts`, `ThemeToggle`, `cn`
- Produces: shell navegável; `<EmConstrucao titulo />`

- [ ] **Step 1: Criar `components/layout/Sidebar.tsx`**

```tsx
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { cn } from '@/lib/utils/cn'

const ITEM =
  'flex items-center gap-2.5 rounded-nav px-2.5 py-[9px] text-[13.5px] font-medium text-tab-idle-ink transition-all hover:bg-tab-idle hover:text-ink'
const ITEM_ATIVO =
  'bg-accent-soft font-semibold text-accent hover:bg-accent-soft hover:text-accent'

const GRUPOS = [
  {
    titulo: 'Financeiro',
    itens: [
      { href: '/dashboard', label: 'Dashboard' },
      { href: '/transacoes', label: 'Transações' },
      { href: '/contas', label: 'Contas' },
      { href: '/cartoes', label: 'Cartões' },
    ],
  },
  {
    titulo: 'Planejamento',
    itens: [
      { href: '/metas', label: 'Metas' },
      { href: '/relatorios', label: 'Relatórios' },
    ],
  },
  {
    titulo: 'Dados',
    itens: [
      { href: '/importacoes', label: 'Importações' },
      { href: '/norte', label: 'Norte' },
    ],
  },
]

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="flex h-screen w-62 min-w-62 flex-col justify-between overflow-y-auto border-r border-line-side bg-surface-side px-3.5 py-5 transition-colors">
      <div className="flex flex-col gap-6.5">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <div className="gradiente-marca flex size-[30px] shrink-0 items-center justify-center rounded-nav">
            <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
              <path
                d="M9 2L10.5 7.5L16 9L10.5 10.5L9 16L7.5 10.5L2 9L7.5 7.5L9 2Z"
                fill="white"
              />
            </svg>
          </div>
          <div className="text-[15px] font-bold tracking-[-0.01em] text-ink-strong">
            Echo
          </div>
        </div>

        {GRUPOS.map((grupo) => (
          <div key={grupo.titulo} className="flex flex-col gap-0.5">
            <div className="mb-1.5 px-2 text-[10px] font-semibold tracking-[0.09em] text-ink-faint uppercase">
              {grupo.titulo}
            </div>
            {grupo.itens.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={pathname === item.href ? 'page' : undefined}
                className={cn(ITEM, pathname === item.href && ITEM_ATIVO)}
              >
                {item.label}
              </Link>
            ))}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between border-t border-line-side p-2 pt-4">
        <Link
          href="/configuracoes"
          aria-current={pathname === '/configuracoes' ? 'page' : undefined}
          className={cn(ITEM, pathname === '/configuracoes' && ITEM_ATIVO)}
        >
          Configurações
        </Link>
        <ThemeToggle />
      </div>
    </aside>
  )
}
```

- [ ] **Step 2: Criar `components/layout/EmConstrucao.tsx`**

Texto copiado do design: "Esta área está em construção" / "Em breve você poderá gerenciar isso por aqui."

```tsx
export function EmConstrucao({ titulo }: { titulo: string }) {
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">
        {titulo}
      </h1>
      <div className="mt-15 flex flex-col items-center gap-2 text-center">
        <div className="text-[15px] font-semibold text-ink">
          Esta área está em construção
        </div>
        <div className="text-[13px] text-ink-soft">
          Em breve você poderá gerenciar isso por aqui.
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Criar `app/(app)/layout.tsx`**

```tsx
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { onboardingConcluido } from '@/lib/db/profile'
import { Sidebar } from '@/components/layout/Sidebar'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const sessao = await auth()
  if (!sessao?.user?.id) redirect('/login')

  // O middleware garante que há sessão, mas não consegue checar o
  // onboarding — ele roda no edge, sem Prisma.
  if (!(await onboardingConcluido(sessao.user.id))) {
    redirect('/boas-vindas')
  }

  return (
    <div className="flex h-screen w-full bg-canvas">
      <Sidebar />
      <main className="h-screen flex-1 overflow-y-auto px-10 pt-7.5 pb-20">
        {children}
      </main>
    </div>
  )
}
```

- [ ] **Step 4: Criar as páginas do shell**

Criar `app/(app)/dashboard/page.tsx`:

```tsx
import { EmConstrucao } from '@/components/layout/EmConstrucao'

export default function DashboardPage() {
  return <EmConstrucao titulo="Dashboard" />
}
```

Repetir o mesmo arquivo para cada rota, trocando apenas o título:

| Arquivo | Título |
|---|---|
| `app/(app)/transacoes/page.tsx` | `Transações` |
| `app/(app)/contas/page.tsx` | `Contas` |
| `app/(app)/cartoes/page.tsx` | `Cartões` |
| `app/(app)/metas/page.tsx` | `Metas` |
| `app/(app)/relatorios/page.tsx` | `Relatórios` |
| `app/(app)/importacoes/page.tsx` | `Importações` |
| `app/(app)/norte/page.tsx` | `Norte` |
| `app/(app)/configuracoes/page.tsx` | `Configurações` |

- [ ] **Step 5: Remover a página raiz padrão do Next**

Substituir `app/page.tsx` por um redirecionamento:

```tsx
import { redirect } from 'next/navigation'

export default function Home() {
  redirect('/dashboard')
}
```

- [ ] **Step 6: Verificar manualmente**

Run: `npm run dev`
Expected: `/` redireciona para `/dashboard`; sem sessão, cai em `/login`. Depois de criar conta e concluir o onboarding, o shell aparece com sidebar navegável e o toggle de tema alterando claro/escuro em todas as áreas — sem nenhuma classe `dark:` no código.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)" app/page.tsx components/layout
git commit -m "feat: adiciona shell autenticado com navegação"
```

---

## Task 11: Teste E2E do fluxo completo

Fecha o critério de conclusão da spec: um usuário consegue criar conta, concluir o onboarding e chegar ao shell.

**Files:**
- Create: `playwright.config.ts`, `e2e/onboarding.spec.ts`
- Modify: `package.json` (script `test:e2e`)

**Interfaces:**
- Consumes: aplicação completa das tasks anteriores
- Produces: nada consumido por outras tasks

- [ ] **Step 1: Instalar o Playwright**

```bash
npm install -D @playwright/test
npx playwright install chromium
```

- [ ] **Step 2: Criar `playwright.config.ts`**

```ts
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
```

- [ ] **Step 3: Adicionar o script ao `package.json`**

```json
"test:e2e": "playwright test"
```

- [ ] **Step 4: Escrever o teste E2E**

Criar `e2e/onboarding.spec.ts`:

```ts
import { test, expect } from '@playwright/test'

/** E-mail único por execução — o cadastro rejeita duplicados. */
function emailUnico() {
  return `teste-${Date.now()}@exemplo.com`
}

test('cadastro e onboarding completo com salário fixo', async ({ page }) => {
  await page.goto('/login')

  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.getByPlaceholder('seu@email.com').fill(emailUnico())
  await page.getByPlaceholder('Senha').fill('senha-de-teste-123')
  await page.getByRole('button', { name: 'Criar conta grátis' }).click()

  await expect(
    page.getByText('Isto não é um app de controle de gastos.'),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Vamos te conhecer' }).click()

  await page.getByPlaceholder('Seu nome').fill('Rafael')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await page.getByRole('button', { name: 'R$ BRL' }).click()
  await page.getByRole('button', { name: '🇧🇷 Brasil' }).click()
  await page.getByRole('button', { name: 'Organizar meus gastos' }).click()

  await expect(
    page.getByText('Você recebe um salário mensal fixo?'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Sim', exact: true }).click()

  await page.getByPlaceholder('0,00').fill('5000,00')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await page.getByRole('button', { name: 'Dia 5' }).click()

  await expect(page.getByText('Quer conectar seus bancos agora?')).toBeVisible()
  await page.getByRole('button', { name: 'Prefiro fazer isso depois' }).click()

  await expect(page.getByText('Prontinho, Rafael.')).toBeVisible()
  await page.getByRole('button', { name: 'Ir para o Dashboard' }).click()

  await expect(page).toHaveURL('/dashboard')
  await expect(page.getByRole('link', { name: 'Transações' })).toBeVisible()
})

test('renda variável pula os passos de valor e dia de pagamento', async ({ page }) => {
  await page.goto('/login')

  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.getByPlaceholder('seu@email.com').fill(emailUnico())
  await page.getByPlaceholder('Senha').fill('senha-de-teste-123')
  await page.getByRole('button', { name: 'Criar conta grátis' }).click()

  await page.getByRole('link', { name: 'Vamos te conhecer' }).click()

  await page.getByPlaceholder('Seu nome').fill('Ana')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'R$ BRL' }).click()
  await page.getByRole('button', { name: '🇧🇷 Brasil' }).click()
  await page.getByRole('button', { name: 'Investir' }).click()

  await page.getByRole('button', { name: 'Não, é variável' }).click()

  // Vai direto para "conectar", sem passar por valor nem dia de pagamento.
  await expect(page.getByText('Quer conectar seus bancos agora?')).toBeVisible()
})
```

- [ ] **Step 5: Rodar o E2E**

Run: `npm run test:e2e`
Expected: 2 testes passando. Se falhar por seletor ambíguo, ajuste usando `exact: true` — não relaxe a asserção.

- [ ] **Step 6: Rodar a suíte completa**

Run: `npm run typecheck && npm test && npm run test:e2e`
Expected: tudo verde. Este é o critério de conclusão da Fundação.

- [ ] **Step 7: Commit**

```bash
git add playwright.config.ts e2e package.json package-lock.json
git commit -m "test: adiciona E2E do cadastro e onboarding"
```

---

## Critério de conclusão da Fundação

Retirado da spec, seção 9. Todos precisam estar verdadeiros:

- [ ] Usuário cria conta por e-mail/senha ou Google
- [ ] Onboarding de 9 passos funciona, incluindo o desvio de renda variável
- [ ] Dados do onboarding persistidos em `UserProfile`
- [ ] Shell autenticado com sidebar navegável entre todas as áreas
- [ ] Tema claro/escuro funciona e persiste entre sessões
- [ ] `lib/finance/money.ts` com testes passando
- [ ] `npm run typecheck && npm test && npm run test:e2e` sem falhas

## Fora de escopo

CRUD de transações, contas e cartões; importação de arquivos; gráficos e agregações; metas; qualquer funcionalidade do Norte; login com Apple; conexão bancária via Open Finance.
