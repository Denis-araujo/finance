# Configurações Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tirar `/configuracoes` do `<EmConstrucao />` e entregar a tela que dá casa ao que não pertence a área nenhuma: corrigir o perfil do onboarding, escolher o tema, trocar a senha, exportar os próprios dados e apagar a conta.

**Architecture:** Cada seção é uma sub-rota (`/configuracoes/<secao>`) sob um `layout.tsx` que segura cabeçalho e navegação lateral. As seções reais são Server Components que buscam só o que precisam e delegam a escrita a Server Actions com validação Zod; as seções sem dono ainda são `<BlocoFuturo />` desabilitado. Toda leitura e escrita passa por `lib/db/`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript strict, Prisma 7, Auth.js v5, Zod, Vitest + Testing Library, Playwright. Nenhuma dependência nova.

## Global Constraints

- **Antes de escrever qualquer código, leia o guia relevante em `node_modules/next/dist/docs/`.** Esta versão do Next tem mudanças de API em relação ao que você "lembra" — vale especialmente para `redirect`, Route Handlers e Server Actions. É exigência do `AGENTS.md` do projeto.
- **Idioma:** todo texto que o usuário lê (interface, rótulos, rotas) em português. Comentários em português. Identificadores em **inglês por padrão**, e em **português quando nomeiam um conceito que o próprio produto chama em português** — é a convenção que o código segue há sete sub-projetos (`CabecalhoPagina`, `EmConstrucao`, `NovaTransacaoModal`, `MetasView`, `PASSOS`, `MOEDAS`, `filtrarDuplicatas`) ao lado dos nomes em inglês da camada de cálculo (`computeInsights`, `parseMoney`, `listAccounts`). Decisão do dono do projeto em 2026-08-08, resolvendo a divergência entre a regra mais estrita escrita nos specs anteriores e a prática do código: **a prática governa.**
- Valores monetários são inteiros em centavos (`Int`), nunca ponto flutuante.
- Componentes nunca chamam Prisma direto. Passam por `lib/db/`.
- Checagem de posse por `userId` mora em `lib/db/`, junto da query.
- TypeScript `strict`. Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- **Nenhuma dependência nova no `package.json`.** `@testing-library/user-event` NÃO está instalado — use `fireEvent` do `@testing-library/react`.
- **Este sub-projeto não muda o schema.** Nenhuma migration, nenhum campo novo.
- **`moedaBase` e `email` não entram no schema de nenhuma Server Action.** Campo travado que trafega pelo cliente é campo editável (decisão 3 do spec).
- **`passwordHash`, `Session` e os tokens de `AuthAccount` nunca saem na exportação.** Todo `findMany` do export usa `select` explícito, nunca `include`.
- Toda recusa acontece **no servidor**, não só no formulário: validação de cliente é conveniência, não proteção.
- Os testes de integração (`lib/db/*.test.ts`) exigem `docker compose up -d` e o banco `echo_test` migrado. Ver README.

Spec completa em `docs/superpowers/specs/2026-08-08-configuracoes-design.md`.

---

## Estrutura de arquivos

```
components/layout/
  BlocoFuturo.tsx           BlocoFuturo.test.tsx      extraído de NorteView.tsx
  CabecalhoPagina.tsx       (modificar) "Meu perfil" vira link

components/ui/
  ThemeProvider.tsx         (modificar) + setTheme
  ThemeProvider.test.tsx    (modificar)

lib/db/
  profile.ts                (modificar) + updateProfile
  profile.test.ts           novo (integração)
  users.ts                  (modificar) + hasPassword, findPasswordHash, updatePassword, deleteUser
  users.test.ts             (modificar)
  userData.ts               userData.test.ts          novo — exportUserData

app/(app)/norte/
  NorteView.tsx             (modificar) importa BlocoFuturo

app/(app)/configuracoes/
  layout.tsx                shell: cabeçalho + nav + children
  SettingsNav.tsx           SettingsNav.test.tsx      client, usePathname
  page.tsx                  redirect para /perfil
  contas/page.tsx           copiloto/page.tsx         notificacoes/page.tsx
  importacoes/page.tsx
  aparencia/page.tsx        AparenciaCards.tsx        AparenciaCards.test.tsx
  perfil/page.tsx           PerfilForm.tsx            PerfilForm.test.tsx
  perfil/actions.ts         actions.test.ts
  seguranca/page.tsx        SenhaForm.tsx             SenhaForm.test.tsx
  seguranca/actions.ts      actions.test.ts
  privacidade/page.tsx      ExcluirContaModal.tsx     ExcluirContaModal.test.tsx
  privacidade/actions.ts    actions.test.ts

app/api/configuracoes/export/
  route.ts

e2e/
  configuracoes.spec.ts
```

**Ordem das tarefas:** a camada `lib/db/` (Tasks 3–5) vem antes das telas que a consomem; as Server Actions vêm antes dos formulários que as chamam. Tasks 1, 2 e 6 são a base compartilhada.

---

## Task 1: Extrair `BlocoFuturo`

Três seções desta tela precisam do bloco desabilitado que hoje é uma função local dentro de `NorteView.tsx`. Extração pura: mesma marcação, mesmo `aria-disabled`, mesmo selo.

**Files:**
- Create: `components/layout/BlocoFuturo.tsx`
- Test: `components/layout/BlocoFuturo.test.tsx`
- Modify: `app/(app)/norte/NorteView.tsx` (remove a função local, importa a nova)

**Interfaces:**
- Consumes: `Card`, `CardTitle` de `components/ui/Card.tsx`
- Produces: `BlocoFuturo({ titulo, descricao }: { titulo: string; descricao: string })` — usado pelas Tasks 7 e 12

- [ ] **Step 1: Write the failing test**

`components/layout/BlocoFuturo.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BlocoFuturo } from './BlocoFuturo'

describe('BlocoFuturo', () => {
  it('marca o grupo como desabilitado e mostra o selo', () => {
    render(
      <BlocoFuturo titulo="Notificações" descricao="Alertas por e-mail e push." />,
    )

    const grupo = screen.getByRole('group', { name: 'Notificações' })
    expect(grupo).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('em breve')).toBeInTheDocument()
    expect(screen.getByText('Alertas por e-mail e push.')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run components/layout/BlocoFuturo.test.tsx`
Expected: FAIL — não existe `./BlocoFuturo`.

- [ ] **Step 3: Create the component**

`components/layout/BlocoFuturo.tsx`:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Bloco desenhado no design mas ainda sem dono implementado. Padrão que este
 * projeto já usou cinco vezes: layout fiel, desabilitado, e o sub-projeto
 * dono preenche depois.
 *
 * Nasceu como função local dentro de NorteView.tsx, no Sub-projeto 6, e saiu
 * de lá quando a tela de Configurações precisou dele em três seções.
 *
 * O selo "em breve" é uma promessa: use este componente só para o que algum
 * sub-projeto futuro vai construir. O que o produto decidiu não ter não
 * aparece na tela (decisão 1 do spec de Configurações).
 */
export function BlocoFuturo({
  titulo,
  descricao,
}: {
  titulo: string
  descricao: string
}) {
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run components/layout/BlocoFuturo.test.tsx`
Expected: PASS

- [ ] **Step 5: Point NorteView at the extracted component**

Em `app/(app)/norte/NorteView.tsx`: apague a função local `BlocoFuturo` **e** o comentário de bloco acima dela (o texto foi para o componente novo), e troque os imports do topo por:

```tsx
import { Card, CardEyebrow } from '@/components/ui/Card'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { BlocoFuturo } from '@/components/layout/BlocoFuturo'
import { InsightItem } from '@/components/copilot/InsightItem'
import type { Insight } from '@/lib/copilot/types'
```

`CardTitle` sai da lista de imports do `Card` — quem usava era só a função removida. O corpo do `NorteView` não muda: as três chamadas `<BlocoFuturo .../>` continuam idênticas.

- [ ] **Step 6: Run the affected suites**

Run: `npx vitest run components/layout/BlocoFuturo.test.tsx "app/(app)/norte"`
Expected: PASS — `NorteView.test.tsx` continua verde, porque a marcação não mudou.

- [ ] **Step 7: Typecheck**

Run: `npm run typecheck`
Expected: sem erros (pega `CardTitle` importado e não usado, se você esqueceu de tirar).

- [ ] **Step 8: Commit**

```bash
git add components/layout/BlocoFuturo.tsx components/layout/BlocoFuturo.test.tsx "app/(app)/norte/NorteView.tsx"
git commit -m "refactor: extrai BlocoFuturo de NorteView para components/layout"
```

---

## Task 2: `setTheme` no `ThemeProvider`

A seção Aparência tem dois cartões (Claro e Escuro) e precisa de escolha direta. O provider hoje só expõe `toggleTheme`.

**Files:**
- Modify: `components/ui/ThemeProvider.tsx`
- Test: `components/ui/ThemeProvider.test.tsx` (acrescenta casos)

**Interfaces:**
- Produces: `useTheme(): { theme: 'light' | 'dark'; setTheme: (theme: Theme) => void; toggleTheme: () => void }` — `setTheme` é consumido pela Task 8

- [ ] **Step 1: Write the failing tests**

Em `components/ui/ThemeProvider.test.tsx`, troque a `Sonda` e acrescente dois casos. O arquivo fica assim (os três testes existentes continuam):

```tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { ThemeProvider, useTheme } from './ThemeProvider'

function Sonda() {
  const { theme, setTheme, toggleTheme } = useTheme()
  return (
    <>
      <button onClick={toggleTheme} data-testid="sonda">
        {theme}
      </button>
      <button onClick={() => setTheme('dark')} data-testid="por-escuro" />
      <button onClick={() => setTheme('light')} data-testid="por-claro" />
    </>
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

  it('setTheme escolhe um tema direto, sem depender do atual', () => {
    render(<ThemeProvider><Sonda /></ThemeProvider>)

    act(() => { screen.getByTestId('por-escuro').click() })
    expect(screen.getByTestId('sonda')).toHaveTextContent('dark')

    // Escolher o mesmo tema de novo é idempotente — os cartões da tela de
    // Aparência chamam setTheme mesmo quando o tema já é aquele.
    act(() => { screen.getByTestId('por-escuro').click() })
    expect(screen.getByTestId('sonda')).toHaveTextContent('dark')
  })

  it('setTheme volta para claro', () => {
    render(<ThemeProvider><Sonda /></ThemeProvider>)

    act(() => { screen.getByTestId('por-escuro').click() })
    act(() => { screen.getByTestId('por-claro').click() })

    expect(screen.getByTestId('sonda')).toHaveTextContent('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run components/ui/ThemeProvider.test.tsx`
Expected: FAIL — `setTheme` não existe no contexto (erro de tipo em tempo de execução: não é função).

- [ ] **Step 3: Expose `setTheme`**

Em `components/ui/ThemeProvider.tsx`, troque o tipo do contexto e o corpo do provider:

```tsx
const ThemeContext = createContext<{
  theme: Theme
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
} | null>(null)
```

e, dentro do `ThemeProvider`, no lugar do `toggleTheme` atual:

```tsx
  // `writeTheme` já é idempotente: escrever o tema atual reescreve o mesmo
  // valor e notifica os assinantes, que leem o mesmo snapshot.
  const setTheme = (next: Theme) => writeTheme(next)
  const toggleTheme = () => setTheme(theme === 'light' ? 'dark' : 'light')

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
```

Nada mais muda: `ThemeToggle` e `CabecalhoPagina` consomem só `toggleTheme`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run components/ui/ThemeProvider.test.tsx`
Expected: PASS (5 testes)

- [ ] **Step 5: Commit**

```bash
git add components/ui/ThemeProvider.tsx components/ui/ThemeProvider.test.tsx
git commit -m "feat: expõe setTheme no ThemeProvider"
```

---

## Task 3: `updateProfile` em `lib/db/profile.ts`

O `upsertProfile` existente exige o registro inteiro, o que forçaria o formulário a devolver `moedaBase` para salvar o nome. Entra uma função que toca só os campos editáveis.

**Files:**
- Modify: `lib/db/profile.ts`
- Test: `lib/db/profile.test.ts` (novo, integração)

**Interfaces:**
- Produces:
  - `type CamposEditaveisPerfil = { nome: string; pais: string; objetivo: Objetivo; recebeSalarioFixo: boolean; salarioAproximado: number | null; diaPagamento: string | null }`
  - `updateProfile(userId: string, data: CamposEditaveisPerfil): Promise<UserProfile>`
  - Consumido pela Task 9.

- [ ] **Step 1: Write the failing test**

`lib/db/profile.test.ts`:

```ts
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { getProfile, updateProfile } from './profile'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/budgets.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

describe('lib/db/profile (integração)', () => {
  let userId: string

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { email: `profile-${Date.now()}@exemplo.com` },
    })
    userId = user.id
  })

  beforeEach(async () => {
    await prisma.userProfile.deleteMany({ where: { userId } })
    await prisma.userProfile.create({
      data: {
        userId,
        nome: 'Rafael',
        pais: 'BR',
        moedaBase: 'BRL',
        objetivo: 'ORGANIZAR',
        recebeSalarioFixo: true,
        salarioAproximado: 980_000,
        diaPagamento: 'Dia 5',
        onboardingConcluido: true,
      },
    })
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.$disconnect()
  })

  it('atualiza os campos editáveis', async () => {
    await updateProfile(userId, {
      nome: 'Rafael Silva',
      pais: 'PT',
      objetivo: 'INVESTIR',
      recebeSalarioFixo: true,
      salarioAproximado: 1_200_000,
      diaPagamento: 'Dia 10',
    })

    const perfil = await getProfile(userId)
    expect(perfil).toMatchObject({
      nome: 'Rafael Silva',
      pais: 'PT',
      objetivo: 'INVESTIR',
      salarioAproximado: 1_200_000,
      diaPagamento: 'Dia 10',
    })
  })

  it('preserva moeda base e onboarding concluído', async () => {
    await updateProfile(userId, {
      nome: 'Rafael Silva',
      pais: 'US',
      objetivo: 'ECONOMIZAR',
      recebeSalarioFixo: false,
      salarioAproximado: null,
      diaPagamento: null,
    })

    const perfil = await getProfile(userId)
    // A moeda é travada na tela porque trocá-la re-rotularia todos os
    // valores sem converter nada. Se ela puder mudar por aqui, a trava da
    // tela é decoração.
    expect(perfil?.moedaBase).toBe('BRL')
    expect(perfil?.onboardingConcluido).toBe(true)
  })

  it('grava nulo no salário e no dia de pagamento', async () => {
    await updateProfile(userId, {
      nome: 'Rafael',
      pais: 'BR',
      objetivo: 'ORGANIZAR',
      recebeSalarioFixo: false,
      salarioAproximado: null,
      diaPagamento: null,
    })

    const perfil = await getProfile(userId)
    expect(perfil?.salarioAproximado).toBeNull()
    expect(perfil?.diaPagamento).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `docker compose up -d && npx vitest run lib/db/profile.test.ts`
Expected: FAIL — `updateProfile` não é exportado.

- [ ] **Step 3: Add `updateProfile`**

Em `lib/db/profile.ts`, acrescente ao final (o `upsertProfile` fica: quem escreve o registro completo é o onboarding):

```ts
/**
 * Campos que a tela de Configurações deixa editar.
 *
 * `moedaBase` fica de fora de propósito: `Transaction` não tem moeda
 * própria e toda a interface formata com `UserProfile.moedaBase`, então
 * trocá-la transformaria R$ 1.000,00 em US$ 1.000,00 na base inteira, sem
 * converter nada. Deixar o campo fora deste tipo é o que impede a Server
 * Action de aceitá-lo — `readOnly` no formulário não protegeria de uma
 * chamada direta à ação.
 */
export type CamposEditaveisPerfil = {
  nome: string
  pais: string
  objetivo: Objetivo
  recebeSalarioFixo: boolean
  salarioAproximado: number | null
  diaPagamento: string | null
}

export function updateProfile(userId: string, data: CamposEditaveisPerfil) {
  return prisma.userProfile.update({ where: { userId }, data })
}
```

e ajuste o import do topo do arquivo:

```ts
import type { Objetivo, Prisma } from '@prisma/client'
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/db/profile.test.ts`
Expected: PASS (3 testes)

- [ ] **Step 5: Commit**

```bash
git add lib/db/profile.ts lib/db/profile.test.ts
git commit -m "feat: adiciona updateProfile com os campos editáveis do perfil"
```

---

## Task 4: senha e exclusão em `lib/db/users.ts`

**Files:**
- Modify: `lib/db/users.ts`
- Test: `lib/db/users.test.ts` (acrescenta casos)

**Interfaces:**
- Produces:
  - `hasPassword(userId: string): Promise<boolean>` — consumido pela Task 12
  - `findPasswordHash(userId: string): Promise<string | null>` — consumido pela Task 11
  - `updatePassword(userId: string, passwordHash: string): Promise<User>` — consumido pela Task 11
  - `deleteUser(userId: string): Promise<User>` — consumido pela Task 13

- [ ] **Step 1: Write the failing tests**

Acrescente a `lib/db/users.test.ts` (mantenha os testes de `userExists` que já existem, e acrescente os imports novos na linha de import de `./users`):

```ts
describe('hasPassword', () => {
  it('é verdadeiro para conta com senha', async () => {
    const user = await prisma.user.create({
      data: { email: `senha-${Date.now()}@exemplo.com`, passwordHash: 'hash-qualquer' },
    })

    expect(await hasPassword(user.id)).toBe(true)
  })

  it('é falso para conta criada pelo Google', async () => {
    const user = await prisma.user.create({
      data: { email: `google-${Date.now()}@exemplo.com` },
    })

    expect(await hasPassword(user.id)).toBe(false)
  })

  it('é falso para usuário inexistente', async () => {
    expect(await hasPassword('nao-existe')).toBe(false)
  })
})

describe('findPasswordHash', () => {
  it('devolve o hash gravado', async () => {
    const user = await prisma.user.create({
      data: { email: `hash-${Date.now()}@exemplo.com`, passwordHash: 'hash-guardado' },
    })

    expect(await findPasswordHash(user.id)).toBe('hash-guardado')
  })

  it('devolve null para conta sem senha', async () => {
    const user = await prisma.user.create({
      data: { email: `sem-hash-${Date.now()}@exemplo.com` },
    })

    expect(await findPasswordHash(user.id)).toBeNull()
  })
})

describe('updatePassword', () => {
  it('troca o hash', async () => {
    const user = await prisma.user.create({
      data: { email: `troca-${Date.now()}@exemplo.com`, passwordHash: 'hash-velho' },
    })

    await updatePassword(user.id, 'hash-novo')

    expect(await findPasswordHash(user.id)).toBe('hash-novo')
  })
})

describe('deleteUser', () => {
  it('apaga o usuário e o domínio dele em cascata', async () => {
    const user = await prisma.user.create({
      data: { email: `apaga-${Date.now()}@exemplo.com`, passwordHash: 'hash' },
    })
    const conta = await prisma.account.create({
      data: {
        userId: user.id,
        nome: 'Conta corrente',
        tipo: 'CORRENTE',
        moeda: 'BRL',
        saldoAtual: 100_000,
      },
    })
    await prisma.transaction.create({
      data: {
        userId: user.id,
        accountId: conta.id,
        data: new Date('2026-08-01T00:00:00Z'),
        valor: 5_000,
        descricao: 'Café',
        tipo: 'DESPESA',
      },
    })

    await deleteUser(user.id)

    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull()
    // O cascade do schema é o que torna a exclusão uma chamada só. Se
    // alguém tirar o onDelete: Cascade, este teste é quem avisa.
    expect(await prisma.account.count({ where: { userId: user.id } })).toBe(0)
    expect(await prisma.transaction.count({ where: { userId: user.id } })).toBe(0)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/db/users.test.ts`
Expected: FAIL — as quatro funções não existem.

- [ ] **Step 3: Implement the four functions**

Acrescente a `lib/db/users.ts`:

```ts
/**
 * Conta criada por OAuth não tem `passwordHash` — o provider Credentials já
 * recusa esse login. A tela de Segurança precisa saber disso para mostrar o
 * formulário de senha ou a explicação do Google, e para isso basta um
 * boolean: o hash em si não sai do banco por aqui.
 */
export async function hasPassword(userId: string): Promise<boolean> {
  const encontrado = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  })
  return encontrado?.passwordHash != null
}

/** Só a Server Action de troca de senha usa isto, para o `bcrypt.compare`. */
export async function findPasswordHash(userId: string): Promise<string | null> {
  const encontrado = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  })
  return encontrado?.passwordHash ?? null
}

export function updatePassword(userId: string, passwordHash: string) {
  return prisma.user.update({ where: { id: userId }, data: { passwordHash } })
}

/** O `onDelete: Cascade` do schema leva contas, cartões, transações, metas,
 * orçamentos, regras e importações junto. Nenhuma limpeza manual. */
export function deleteUser(userId: string) {
  return prisma.user.delete({ where: { id: userId } })
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/db/users.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/db/users.ts lib/db/users.test.ts
git commit -m "feat: adiciona consulta de senha e exclusão de usuário em lib/db/users"
```

---

## Task 5: `exportUserData`

O único ponto do produto que serializa um usuário inteiro para um arquivo. O teste que mais importa é o de vazamento.

**Files:**
- Create: `lib/db/userData.ts`
- Test: `lib/db/userData.test.ts` (integração)

**Interfaces:**
- Produces: `exportUserData(userId: string): Promise<DadosExportados>` e `type DadosExportados` — consumidos pela Task 15

- [ ] **Step 1: Write the failing test**

`lib/db/userData.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { exportUserData } from './userData'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

const HASH_SECRETO = 'hash-secreto-que-nao-pode-vazar'
const TOKEN_SECRETO = 'token-oauth-que-nao-pode-vazar'

describe('lib/db/userData (integração)', () => {
  let userA: string
  let userB: string

  beforeAll(async () => {
    const a = await prisma.user.create({
      data: { email: `export-a-${Date.now()}@exemplo.com`, passwordHash: HASH_SECRETO },
    })
    const b = await prisma.user.create({
      data: { email: `export-b-${Date.now()}@exemplo.com` },
    })
    userA = a.id
    userB = b.id

    await prisma.authAccount.create({
      data: {
        userId: userA,
        type: 'oauth',
        provider: 'google',
        providerAccountId: `conta-${Date.now()}`,
        access_token: TOKEN_SECRETO,
      },
    })

    await prisma.userProfile.create({
      data: {
        userId: userA,
        nome: 'Rafael',
        pais: 'BR',
        moedaBase: 'BRL',
        objetivo: 'ORGANIZAR',
        onboardingConcluido: true,
      },
    })

    const conta = await prisma.account.create({
      data: { userId: userA, nome: 'Conta corrente', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 500_000 },
    })
    await prisma.transaction.create({
      data: {
        userId: userA,
        accountId: conta.id,
        data: new Date('2026-08-01T00:00:00Z'),
        valor: 12_345,
        descricao: 'Mercado',
        tipo: 'DESPESA',
      },
    })
    const meta = await prisma.goal.create({
      data: { userId: userA, nome: 'Reserva', valorAlvo: 6_000_000, valorAtual: 100_000 },
    })
    await prisma.goalContribution.create({
      data: { goalId: meta.id, valor: 100_000, data: new Date('2026-08-01T00:00:00Z') },
    })

    // Dado do outro usuário, para provar o recorte por userId.
    const contaB = await prisma.account.create({
      data: { userId: userB, nome: 'Conta do B', tipo: 'CORRENTE', moeda: 'BRL', saldoAtual: 1 },
    })
    await prisma.transaction.create({
      data: {
        userId: userB,
        accountId: contaB.id,
        data: new Date('2026-08-01T00:00:00Z'),
        valor: 999,
        descricao: 'Transação do B',
        tipo: 'DESPESA',
      },
    })
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } })
    await prisma.$disconnect()
  })

  it('traz o domínio do usuário', async () => {
    const dados = await exportUserData(userA)

    expect(dados.perfil).toMatchObject({ nome: 'Rafael', moedaBase: 'BRL' })
    expect(dados.contas).toHaveLength(1)
    expect(dados.transacoes).toHaveLength(1)
    expect(dados.transacoes[0]).toMatchObject({ descricao: 'Mercado', valor: 12_345 })
    expect(dados.metas[0].contributions).toHaveLength(1)
  })

  it('não vaza segredo de autenticação nenhum', async () => {
    const dados = await exportUserData(userA)
    const serializado = JSON.stringify(dados)

    // Este é o teste que justifica o `select` explícito de cada modelo. A
    // regressão clássica é trocar um select por um include conveniente e
    // levar o hash de senha junto, sem que nada quebre.
    expect(serializado).not.toContain(HASH_SECRETO)
    expect(serializado).not.toContain(TOKEN_SECRETO)
    expect(serializado).not.toContain('passwordHash')
    expect(serializado).not.toContain('access_token')
  })

  it('não traz dado de outro usuário', async () => {
    const dados = await exportUserData(userA)

    expect(JSON.stringify(dados)).not.toContain('Transação do B')
    expect(dados.contas.every((conta) => conta.nome !== 'Conta do B')).toBe(true)
  })

  it('devolve listas vazias para conta sem nada', async () => {
    const dados = await exportUserData(userB)

    expect(dados.perfil).toBeNull()
    expect(dados.transacoes).toEqual([])
    expect(dados.metas).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/db/userData.test.ts`
Expected: FAIL — não existe `./userData`.

- [ ] **Step 3: Implement `exportUserData`**

`lib/db/userData.ts`:

```ts
import { prisma } from './client'

/**
 * Despejo completo do domínio de um usuário, para a exportação de dados.
 *
 * Cada modelo lista os campos com `select` explícito, e isso é regra, não
 * estilo: `passwordHash`, `Session` e os tokens de `AuthAccount` são
 * segredos de autenticação, não "meus dados". Um `include` conveniente os
 * levaria para um arquivo JSON na pasta de Downloads do usuário.
 *
 * Valores continuam em centavos e datas em ISO, como no banco — o arquivo é
 * um despejo fiel, não um relatório. O CSV de /relatorios é a outra coisa:
 * recorta o mês corrente e é feito para o Excel.
 */
export async function exportUserData(userId: string) {
  const [
    perfil,
    contas,
    cartoes,
    categorias,
    transacoes,
    parcelas,
    orcamentos,
    metas,
    regras,
    importacoes,
  ] = await Promise.all([
    prisma.userProfile.findUnique({
      where: { userId },
      select: {
        nome: true,
        pais: true,
        moedaBase: true,
        objetivo: true,
        recebeSalarioFixo: true,
        salarioAproximado: true,
        diaPagamento: true,
        criadoEm: true,
      },
    }),
    prisma.account.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        nome: true,
        instituicao: true,
        tipo: true,
        moeda: true,
        saldoAtual: true,
        arquivada: true,
        criadoEm: true,
      },
    }),
    prisma.creditCard.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        accountId: true,
        nome: true,
        bandeira: true,
        limite: true,
        diaFechamento: true,
        diaVencimento: true,
        arquivado: true,
        criadoEm: true,
      },
    }),
    prisma.category.findMany({
      where: { userId },
      orderBy: { nome: 'asc' },
      select: { id: true, nome: true, icone: true, cor: true, tipo: true, parentId: true },
    }),
    prisma.transaction.findMany({
      where: { userId },
      orderBy: { data: 'asc' },
      select: {
        id: true,
        data: true,
        valor: true,
        descricao: true,
        tipo: true,
        status: true,
        origem: true,
        accountId: true,
        creditCardId: true,
        categoryId: true,
        installmentId: true,
        importId: true,
        transferId: true,
        criadoEm: true,
      },
    }),
    prisma.installment.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        creditCardId: true,
        descricao: true,
        valorTotal: true,
        numeroParcelas: true,
        primeiraData: true,
        criadoEm: true,
      },
    }),
    prisma.budget.findMany({
      where: { userId },
      orderBy: { mesReferencia: 'asc' },
      select: { id: true, categoryId: true, valorMensal: true, mesReferencia: true },
    }),
    prisma.goal.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        nome: true,
        icone: true,
        valorAlvo: true,
        valorAtual: true,
        prazo: true,
        concluida: true,
        criadoEm: true,
        contributions: {
          orderBy: { data: 'asc' },
          select: { id: true, valor: true, data: true, criadoEm: true },
        },
      },
    }),
    prisma.categoryRule.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        padraoDescricao: true,
        categoryId: true,
        ativa: true,
        criadoEm: true,
      },
    }),
    prisma.import.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        nomeArquivo: true,
        formato: true,
        status: true,
        totalLinhas: true,
        totalImportadas: true,
        totalRevisao: true,
        erro: true,
        criadoEm: true,
      },
    }),
  ])

  return {
    perfil,
    contas,
    cartoes,
    categorias,
    transacoes,
    parcelas,
    orcamentos,
    metas,
    regras,
    importacoes,
  }
}

export type DadosExportados = Awaited<ReturnType<typeof exportUserData>>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/db/userData.test.ts`
Expected: PASS (4 testes)

- [ ] **Step 5: Commit**

```bash
git add lib/db/userData.ts lib/db/userData.test.ts
git commit -m "feat: adiciona exportUserData com select explícito por modelo"
```

---

## Task 6: shell da tela — layout, navegação e redirect

**Files:**
- Create: `app/(app)/configuracoes/layout.tsx`, `app/(app)/configuracoes/SettingsNav.tsx`
- Modify: `app/(app)/configuracoes/page.tsx` (hoje é `<EmConstrucao />`)
- Test: `app/(app)/configuracoes/SettingsNav.test.tsx`

**Interfaces:**
- Consumes: `CabecalhoPagina`, `requireProfile`, `getProfile`, `auth`, `cn`
- Produces: as oito rotas filhas renderizam dentro deste layout. As Tasks 7–14 criam as `page.tsx` de cada uma.

- [ ] **Step 1: Check the Next docs for `redirect` and layouts**

Leia `node_modules/next/dist/docs/` sobre roteamento e `redirect` antes de escrever. Confirme de onde `redirect` é importado nesta versão e se um `layout.tsx` aninhado dentro de um route group se comporta como você espera. Anote qualquer divergência no comentário do arquivo.

- [ ] **Step 2: Write the failing test**

`app/(app)/configuracoes/SettingsNav.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const pathname = vi.hoisted(() => ({ atual: '/configuracoes/perfil' }))
vi.mock('next/navigation', () => ({ usePathname: () => pathname.atual }))

import { SettingsNav } from './SettingsNav'

describe('SettingsNav', () => {
  it('lista as oito seções na ordem do design', () => {
    render(<SettingsNav />)

    const itens = screen.getAllByRole('link').map((link) => link.textContent)
    expect(itens).toEqual([
      'Perfil',
      'Contas e Integrações',
      'Preferências do Copiloto',
      'Notificações',
      'Importações',
      'Aparência',
      'Segurança',
      'Privacidade e Dados',
    ])
  })

  it('marca a seção atual com aria-current', () => {
    pathname.atual = '/configuracoes/seguranca'
    render(<SettingsNav />)

    expect(screen.getByRole('link', { name: 'Segurança' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: 'Perfil' })).not.toHaveAttribute(
      'aria-current',
    )
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run "app/(app)/configuracoes/SettingsNav.test.tsx"`
Expected: FAIL — não existe `./SettingsNav`.

- [ ] **Step 4: Create `SettingsNav`**

`app/(app)/configuracoes/SettingsNav.tsx`:

```tsx
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils/cn'

/** Ordem e rótulos vêm de SETTINGS_SECTIONS no design (Dashboard v2). */
const SECOES = [
  { href: '/configuracoes/perfil', label: 'Perfil' },
  { href: '/configuracoes/contas', label: 'Contas e Integrações' },
  { href: '/configuracoes/copiloto', label: 'Preferências do Copiloto' },
  { href: '/configuracoes/notificacoes', label: 'Notificações' },
  { href: '/configuracoes/importacoes', label: 'Importações' },
  { href: '/configuracoes/aparencia', label: 'Aparência' },
  { href: '/configuracoes/seguranca', label: 'Segurança' },
  { href: '/configuracoes/privacidade', label: 'Privacidade e Dados' },
]

export function SettingsNav() {
  const pathname = usePathname()

  return (
    <nav
      aria-label="Seções de configurações"
      className="flex flex-col gap-0.5 rounded-card border border-line bg-surface p-2.5 shadow-card md:sticky md:top-0"
    >
      {SECOES.map((secao) => {
        const ativo = pathname === secao.href
        return (
          <Link
            key={secao.href}
            href={secao.href}
            aria-current={ativo ? 'page' : undefined}
            className={cn(
              'rounded-control px-3 py-2.5 text-[13.5px] transition-colors',
              ativo
                ? 'bg-accent-soft font-semibold text-accent'
                : 'font-medium text-ink-soft hover:bg-tab-idle',
            )}
          >
            {secao.label}
          </Link>
        )
      })}
    </nav>
  )
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run "app/(app)/configuracoes/SettingsNav.test.tsx"`
Expected: PASS (2 testes)

- [ ] **Step 6: Create the layout**

`app/(app)/configuracoes/layout.tsx`:

```tsx
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from '../requireProfile'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { SettingsNav } from './SettingsNav'

/**
 * Shell das Configurações: cabeçalho e navegação lateral ficam aqui, e cada
 * seção é uma rota filha que busca só o que precisa (decisão 2 do spec) —
 * Perfil consulta o banco, Aparência não consulta nada.
 *
 * O perfil é carregado uma vez, para o cabeçalho.
 */
export default async function ConfiguracoesLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const sessao = (await auth())!
  const userId = sessao.user!.id!

  const perfil = await requireProfile(userId, await getProfile(userId))

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Configurações"
        subtitulo="Gerencie sua conta, preferências e integrações"
        nomeUsuario={perfil.nome}
        email={sessao.user!.email ?? ''}
      />

      <div className="grid items-start gap-6 md:grid-cols-[220px_1fr]">
        <SettingsNav />
        <div className="flex min-w-0 flex-col gap-5">{children}</div>
      </div>
    </div>
  )
}
```

- [ ] **Step 7: Replace the placeholder page with a redirect**

`app/(app)/configuracoes/page.tsx`, inteiro:

```tsx
import { redirect } from 'next/navigation'

/** A tela não tem conteúdo próprio: a primeira seção é o Perfil. */
export default function ConfiguracoesPage() {
  redirect('/configuracoes/perfil')
}
```

- [ ] **Step 8: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: sem erros. As rotas filhas ainda não existem — o build só quebraria ao navegar, e as Tasks 7–14 as criam.

- [ ] **Step 9: Commit**

```bash
git add "app/(app)/configuracoes"
git commit -m "feat: monta o shell de /configuracoes com navegação por sub-rotas"
```

---

## Task 7: as quatro seções sem dado

Contas e Integrações, Preferências do Copiloto, Notificações e Importações. Nenhuma consulta o banco.

**Files:**
- Create: `app/(app)/configuracoes/contas/page.tsx`, `app/(app)/configuracoes/copiloto/page.tsx`, `app/(app)/configuracoes/notificacoes/page.tsx`, `app/(app)/configuracoes/importacoes/page.tsx`

**Interfaces:**
- Consumes: `BlocoFuturo` (Task 1), `Card`, `CardTitle`

- [ ] **Step 1: Contas e Integrações**

`app/(app)/configuracoes/contas/page.tsx`:

```tsx
import Link from 'next/link'
import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Sem BlocoFuturo de propósito. O design desenha "Sincronizar agora" e
 * "Reconectar", mas Open Finance foi descartado na Fundação — isso é
 * decisão, não atraso, e o selo "em breve" é uma promessa (decisão 1 do
 * spec). A seção fica porque tem verdade a dizer: as contas existem, são
 * manuais, e moram em /contas.
 */
export default function ContasSettingsPage() {
  return (
    <Card>
      <CardTitle>Contas e Integrações</CardTitle>
      <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
        O Echo não se conecta a bancos. Suas contas são cadastradas por você e
        alimentadas pela importação de extratos e faturas — é assim que os
        seus dados ficam só na sua máquina.
      </p>
      <Link
        href="/contas"
        className="mt-4 inline-block text-[12.5px] font-semibold text-accent hover:underline"
      >
        Ver minhas contas →
      </Link>
    </Card>
  )
}
```

- [ ] **Step 2: Preferências do Copiloto**

`app/(app)/configuracoes/copiloto/page.tsx`:

```tsx
import { BlocoFuturo } from '@/components/layout/BlocoFuturo'

/**
 * O spec de Norte (Sub-projeto 6) empurrou estas configurações "para o
 * sub-projeto dela". Ele passa a existir aqui — e a resposta, por ora, é que
 * não há o que configurar: as regras do Echo são determinísticas e não têm
 * tom, e não existe briefing nem detecção de assinatura ociosa.
 */
export default function CopilotoSettingsPage() {
  return (
    <>
      <BlocoFuturo
        titulo="Tom de comunicação"
        descricao="Escolher se o Echo fala de forma direta, equilibrada ou detalhada."
      />
      <BlocoFuturo
        titulo="Insights proativos"
        descricao="Deixar o Echo analisar seus dados sozinho e avisar quando encontrar algo relevante."
      />
      <BlocoFuturo
        titulo="Briefing diário"
        descricao="Receber um resumo do seu dinheiro ao abrir o produto."
      />
      <BlocoFuturo
        titulo="Alertas de assinaturas ociosas"
        descricao="Ser avisado quando uma assinatura recorrente tiver uso baixo."
      />
    </>
  )
}
```

- [ ] **Step 3: Notificações**

`app/(app)/configuracoes/notificacoes/page.tsx`:

```tsx
import { BlocoFuturo } from '@/components/layout/BlocoFuturo'

export default function NotificacoesSettingsPage() {
  return (
    <>
      <BlocoFuturo
        titulo="Notificações push"
        descricao="Alertas em tempo real no navegador."
      />
      <BlocoFuturo
        titulo="Resumo por e-mail"
        descricao="Receber periodicamente um resumo do seu mês por e-mail."
      />
      <BlocoFuturo
        titulo="Vencimentos de contas"
        descricao="Ser avisado antes de uma fatura ou conta vencer."
      />
      <BlocoFuturo
        titulo="Relatório semanal"
        descricao="Receber toda semana um resumo dos seus gastos."
      />
    </>
  )
}
```

- [ ] **Step 4: Importações**

`app/(app)/configuracoes/importacoes/page.tsx`:

```tsx
import Link from 'next/link'
import { Card, CardTitle } from '@/components/ui/Card'
import { BlocoFuturo } from '@/components/layout/BlocoFuturo'

export default function ImportacoesSettingsPage() {
  return (
    <>
      <Card>
        <CardTitle>Histórico de importações</CardTitle>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
          Todos os arquivos que você já enviou, com quantas transações cada um
          trouxe e o que ficou pendente de revisão.
        </p>
        <Link
          href="/importacoes"
          className="mt-4 inline-block text-[12.5px] font-semibold text-accent hover:underline"
        >
          Ir para o histórico de importações →
        </Link>
      </Card>

      <BlocoFuturo
        titulo="Categorizar automaticamente após importar"
        descricao="Aplicar as categorias sugeridas sem passar pela tela de revisão."
      />
    </>
  )
}
```

- [ ] **Step 5: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: sem erros.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/configuracoes/contas" "app/(app)/configuracoes/copiloto" "app/(app)/configuracoes/notificacoes" "app/(app)/configuracoes/importacoes"
git commit -m "feat: adiciona as seções de Contas, Copiloto, Notificações e Importações"
```

---

## Task 8: seção Aparência

**Files:**
- Create: `app/(app)/configuracoes/aparencia/page.tsx`, `app/(app)/configuracoes/aparencia/AparenciaCards.tsx`
- Test: `app/(app)/configuracoes/aparencia/AparenciaCards.test.tsx`

**Interfaces:**
- Consumes: `useTheme` com `setTheme` (Task 2)

- [ ] **Step 1: Write the failing test**

`app/(app)/configuracoes/aparencia/AparenciaCards.test.tsx`:

```tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ThemeProvider } from '@/components/ui/ThemeProvider'
import { AparenciaCards } from './AparenciaCards'

function renderizar() {
  return render(
    <ThemeProvider>
      <AparenciaCards />
    </ThemeProvider>,
  )
}

describe('AparenciaCards', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('marca o tema atual com aria-pressed', () => {
    renderizar()

    expect(screen.getByRole('button', { name: 'Claro' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Escuro' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('escolhe o tema escuro', () => {
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Escuro' }))

    expect(screen.getByRole('button', { name: 'Escuro' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('clicar no tema já ativo não desliga nada', () => {
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Claro' }))

    expect(screen.getByRole('button', { name: 'Claro' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run "app/(app)/configuracoes/aparencia"`
Expected: FAIL — não existe `./AparenciaCards`.

- [ ] **Step 3: Create the component**

`app/(app)/configuracoes/aparencia/AparenciaCards.tsx`:

```tsx
'use client'

import { useTheme } from '@/components/ui/ThemeProvider'
import { cn } from '@/lib/utils/cn'

/**
 * Os dois cartões de tema do design. É a única superfície das Configurações
 * que não fala com o servidor: o tema vive no localStorage (decisão 4 do
 * spec), e o ThemeProvider é o único ponto que conhece a origem do valor.
 */
export function AparenciaCards() {
  const { theme, setTheme } = useTheme()

  // As cores das amostras são fixas, não tokens do tema. Um token como
  // `bg-canvas` inverte junto com o tema, e o cartão "Claro" passaria a
  // exibir um retângulo escuro quando o modo escuro estivesse ativo — o
  // oposto do que a amostra promete. Os valores são os mesmos que
  // app/globals.css usa para `--color-canvas` em cada tema.
  const opcoes = [
    {
      valor: 'light' as const,
      label: 'Claro',
      amostra: 'bg-[oklch(97.6%_0.005_250)] border-[oklch(90%_0.008_250)]',
    },
    {
      valor: 'dark' as const,
      label: 'Escuro',
      amostra: 'bg-[oklch(19%_0.014_262)] border-[oklch(30%_0.016_262)]',
    },
  ]

  return (
    <div className="flex flex-col gap-3.5 sm:flex-row">
      {opcoes.map((opcao) => {
        const ativo = theme === opcao.valor
        return (
          <button
            key={opcao.valor}
            type="button"
            aria-pressed={ativo}
            onClick={() => setTheme(opcao.valor)}
            className={cn(
              'flex-1 cursor-pointer rounded-card border p-5 text-left transition-colors',
              ativo
                ? 'border-accent bg-accent-soft'
                : 'border-line bg-surface hover:border-field-line',
            )}
          >
            <div className={cn('mb-3.5 h-16 w-full rounded-control border', opcao.amostra)} />
            <div className="text-[13.5px] font-semibold text-ink">{opcao.label}</div>
          </button>
        )
      })}
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run "app/(app)/configuracoes/aparencia"`
Expected: PASS (3 testes)

- [ ] **Step 5: Create the page**

`app/(app)/configuracoes/aparencia/page.tsx`:

```tsx
import { Card, CardTitle } from '@/components/ui/Card'
import { AparenciaCards } from './AparenciaCards'

export default function AparenciaSettingsPage() {
  return (
    <Card>
      <CardTitle>Tema</CardTitle>
      <p className="mt-1 mb-4 text-[12.5px] text-ink-soft">
        Escolha como o produto aparece para você. A escolha vale neste
        navegador.
      </p>
      <AparenciaCards />
    </Card>
  )
}
```

- [ ] **Step 6: Typecheck**

Run: `npm run typecheck`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)/configuracoes/aparencia"
git commit -m "feat: adiciona a seção de Aparência com os cartões de tema"
```

---

## Task 9: Server Action do perfil

**Files:**
- Create: `app/(app)/configuracoes/perfil/actions.ts`
- Test: `app/(app)/configuracoes/perfil/actions.test.ts`

**Interfaces:**
- Consumes: `getProfile`, `updateProfile` (Task 3), `parseMoney`, `PAISES`, `DIAS_PAGAMENTO`, `OBJETIVOS`
- Produces:
  - `type PerfilData = { nome: string; pais: string; objetivo: Objetivo; recebeSalarioFixo: boolean; salarioAproximado: string; diaPagamento: string }`
  - `salvarPerfil(data: PerfilData): Promise<ActionResult>`
  - Consumidos pela Task 10.

- [ ] **Step 1: Write the failing tests**

`app/(app)/configuracoes/perfil/actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

// vi.mock é içado para o topo, então os imports abaixo já chegam mockados —
// mesma forma de app/(app)/metas/actions.test.ts.
vi.mock('@/lib/db/profile', () => ({ getProfile: vi.fn(), updateProfile: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { getProfile, updateProfile } from '@/lib/db/profile'
import { auth } from '@/lib/auth'
import { salvarPerfil, type PerfilData } from './actions'

const PERFIL_NO_BANCO = {
  id: 'perfil-1',
  userId: 'user-1',
  nome: 'Rafael',
  pais: 'BR',
  moedaBase: 'BRL',
  objetivo: 'ORGANIZAR',
  recebeSalarioFixo: true,
  salarioAproximado: 980_000,
  diaPagamento: 'Dia 5',
  onboardingConcluido: true,
  criadoEm: new Date('2026-07-25T00:00:00Z'),
  atualizadoEm: new Date('2026-07-25T00:00:00Z'),
}

const VALIDO: PerfilData = {
  nome: 'Rafael Silva',
  pais: 'BR',
  objetivo: 'INVESTIR',
  recebeSalarioFixo: true,
  salarioAproximado: '12.000,00',
  diaPagamento: 'Dia 10',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(getProfile).mockResolvedValue(PERFIL_NO_BANCO as never)
  vi.mocked(updateProfile).mockResolvedValue(PERFIL_NO_BANCO as never)
})

describe('salvarPerfil', () => {
  it('salva os campos editáveis convertendo o salário para centavos', async () => {
    const result = await salvarPerfil(VALIDO)

    expect(result).toEqual({ ok: true })
    expect(updateProfile).toHaveBeenCalledWith('user-1', {
      nome: 'Rafael Silva',
      pais: 'BR',
      objetivo: 'INVESTIR',
      recebeSalarioFixo: true,
      salarioAproximado: 1_200_000,
      diaPagamento: 'Dia 10',
    })
  })

  it('nunca escreve moeda base nem e-mail', async () => {
    await salvarPerfil(VALIDO)

    const [, escrito] = vi.mocked(updateProfile).mock.calls[0]
    expect(escrito).not.toHaveProperty('moedaBase')
    expect(escrito).not.toHaveProperty('email')
  })

  it('interpreta o valor com a moeda do banco, não com a do formulário', async () => {
    vi.mocked(getProfile).mockResolvedValue({
      ...PERFIL_NO_BANCO,
      moedaBase: 'USD',
    } as never)

    // "1,200.00" só vale 1200 se lido como dólar; lido como real daria 120000.
    await salvarPerfil({ ...VALIDO, salarioAproximado: '1,200.00' })

    expect(updateProfile).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ salarioAproximado: 120_000 }),
    )
  })

  it('limpa salário e dia de pagamento quando o salário fixo é desmarcado', async () => {
    await salvarPerfil({
      ...VALIDO,
      recebeSalarioFixo: false,
      salarioAproximado: '12.000,00',
      diaPagamento: 'Dia 10',
    })

    expect(updateProfile).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        recebeSalarioFixo: false,
        salarioAproximado: null,
        diaPagamento: null,
      }),
    )
  })

  it('aceita salário fixo sem valor informado', async () => {
    await salvarPerfil({ ...VALIDO, salarioAproximado: '', diaPagamento: '' })

    expect(updateProfile).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ salarioAproximado: null, diaPagamento: null }),
    )
  })

  it('recusa nome vazio', async () => {
    const result = await salvarPerfil({ ...VALIDO, nome: '   ' })

    expect(result).toEqual({ ok: false, error: 'Informe seu nome.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa país fora da lista', async () => {
    const result = await salvarPerfil({ ...VALIDO, pais: 'ZZ' })

    expect(result).toEqual({ ok: false, error: 'Selecione um país da lista.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa dia de pagamento fora da lista', async () => {
    const result = await salvarPerfil({ ...VALIDO, diaPagamento: 'Dia 31' })

    expect(result).toEqual({
      ok: false,
      error: 'Selecione um dia de pagamento da lista.',
    })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa salário zerado ou negativo', async () => {
    const result = await salvarPerfil({ ...VALIDO, salarioAproximado: '0,00' })

    expect(result).toEqual({ ok: false, error: 'Informe um salário maior que zero.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa sem sessão', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const result = await salvarPerfil(VALIDO)

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa quando não há perfil', async () => {
    vi.mocked(getProfile).mockResolvedValue(null as never)

    const result = await salvarPerfil(VALIDO)

    expect(result).toEqual({ ok: false, error: 'Perfil não encontrado.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run "app/(app)/configuracoes/perfil"`
Expected: FAIL — não existe `./actions`.

- [ ] **Step 3: Implement the action**

`app/(app)/configuracoes/perfil/actions.ts`:

```ts
'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import type { Objetivo } from '@prisma/client'
import { auth } from '@/lib/auth'
import { getProfile, updateProfile } from '@/lib/db/profile'
import { parseMoney } from '@/lib/finance/money'
import { PAISES, DIAS_PAGAMENTO, OBJETIVOS } from '@/lib/finance/types'

export type ActionResult = { ok: true } | { ok: false; error: string }

/**
 * `moedaBase` e `email` não estão aqui de propósito: campo travado que
 * trafega pelo cliente é campo editável, porque uma chamada direta à ação
 * não passa pelo formulário (decisão 3 do spec).
 */
const perfilSchema = z.object({
  nome: z.string().trim().min(1, { message: 'Informe seu nome.' }),
  // As listas são as mesmas que o onboarding consome. Duas telas escrevendo
  // no mesmo campo a partir de listas diferentes criam valor que só uma
  // delas sabe exibir — por isso a validação aponta para a fonte, em vez de
  // repetir os códigos aqui.
  pais: z.string().refine((code) => PAISES.some((pais) => pais.code === code), {
    message: 'Selecione um país da lista.',
  }),
  objetivo: z.string().refine(
    (id) => OBJETIVOS.some((objetivo) => objetivo.id === id),
    { message: 'Selecione um objetivo da lista.' },
  ),
  recebeSalarioFixo: z.boolean(),
  salarioAproximado: z.string(),
  diaPagamento: z
    .string()
    .refine(
      (dia) => dia === '' || DIAS_PAGAMENTO.some((opcao) => opcao === dia),
      { message: 'Selecione um dia de pagamento da lista.' },
    ),
})

export type PerfilData = {
  nome: string
  pais: string
  objetivo: Objetivo
  recebeSalarioFixo: boolean
  salarioAproximado: string
  diaPagamento: string
}

export async function salvarPerfil(data: PerfilData): Promise<ActionResult> {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return { ok: false, error: 'Sessão expirada.' }

  const parsed = perfilSchema.safeParse(data)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const perfil = await getProfile(userId)
  if (!perfil) return { ok: false, error: 'Perfil não encontrado.' }

  // Desmarcar o salário fixo limpa os dependentes: o onboarding pula esses
  // passos quando a resposta é não, e manter os valores antigos deixaria um
  // salário fantasma alimentando cálculo de verdade.
  let salarioAproximado: number | null = null
  let diaPagamento: string | null = null

  if (parsed.data.recebeSalarioFixo) {
    if (parsed.data.salarioAproximado.trim() !== '') {
      // A moeda vem do banco, nunca do formulário.
      const centavos = parseMoney(parsed.data.salarioAproximado, perfil.moedaBase)
      if (centavos === null || centavos <= 0) {
        return { ok: false, error: 'Informe um salário maior que zero.' }
      }
      salarioAproximado = centavos
    }
    diaPagamento = parsed.data.diaPagamento === '' ? null : parsed.data.diaPagamento
  }

  await updateProfile(userId, {
    nome: parsed.data.nome,
    pais: parsed.data.pais,
    objetivo: parsed.data.objetivo as Objetivo,
    recebeSalarioFixo: parsed.data.recebeSalarioFixo,
    salarioAproximado,
    diaPagamento,
  })

  revalidatePath('/configuracoes/perfil')
  return { ok: true }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run "app/(app)/configuracoes/perfil"`
Expected: PASS (11 testes)

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/configuracoes/perfil"
git commit -m "feat: adiciona a Server Action de edição de perfil"
```

---

## Task 10: formulário e página do Perfil

**Files:**
- Create: `app/(app)/configuracoes/perfil/PerfilForm.tsx`, `app/(app)/configuracoes/perfil/page.tsx`
- Test: `app/(app)/configuracoes/perfil/PerfilForm.test.tsx`

**Interfaces:**
- Consumes: `salvarPerfil`, `PerfilData` (Task 9); `formatMoney`, `Currency`; `PAISES`, `OBJETIVOS`, `DIAS_PAGAMENTO`
- Produces: `PerfilForm({ email, moeda, inicial }: { email: string; moeda: Currency; inicial: PerfilData })`

- [ ] **Step 1: Write the failing tests**

`app/(app)/configuracoes/perfil/PerfilForm.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('./actions', () => ({ salvarPerfil: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { salvarPerfil } from './actions'
import { PerfilForm } from './PerfilForm'
import type { PerfilData } from './actions'

const INICIAL: PerfilData = {
  nome: 'Rafael',
  pais: 'BR',
  objetivo: 'ORGANIZAR',
  recebeSalarioFixo: true,
  salarioAproximado: 'R$ 9.800,00',
  diaPagamento: 'Dia 5',
}

function renderizar(inicial: PerfilData = INICIAL) {
  return render(
    <PerfilForm email="rafael@exemplo.com" moeda="BRL" inicial={inicial} />,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(salvarPerfil).mockResolvedValue({ ok: true })
})

describe('PerfilForm', () => {
  it('mostra e-mail e moeda como texto, não como campo', () => {
    renderizar()

    expect(screen.getByText('rafael@exemplo.com')).toBeInTheDocument()
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Moeda base')).not.toBeInTheDocument()
  })

  it('envia os campos editados', async () => {
    renderizar()

    fireEvent.change(screen.getByLabelText('Nome completo'), {
      target: { value: 'Rafael Silva' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() =>
      expect(salvarPerfil).toHaveBeenCalledWith({
        nome: 'Rafael Silva',
        pais: 'BR',
        objetivo: 'ORGANIZAR',
        recebeSalarioFixo: true,
        salarioAproximado: 'R$ 9.800,00',
        diaPagamento: 'Dia 5',
      }),
    )
  })

  it('esconde salário e dia de pagamento ao desmarcar o salário fixo', () => {
    renderizar()

    expect(screen.getByLabelText('Salário aproximado')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Recebo um salário fixo'))

    expect(screen.queryByLabelText('Salário aproximado')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Dia de pagamento')).not.toBeInTheDocument()
  })

  it('mostra o erro do servidor', async () => {
    vi.mocked(salvarPerfil).mockResolvedValue({
      ok: false,
      error: 'Informe seu nome.',
    })
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Informe seu nome.')
  })

  it('confirma o salvamento', async () => {
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByText('Alterações salvas.')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run "app/(app)/configuracoes/perfil/PerfilForm.test.tsx"`
Expected: FAIL — não existe `./PerfilForm`.

- [ ] **Step 3: Create the form**

`app/(app)/configuracoes/perfil/PerfilForm.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card, CardTitle } from '@/components/ui/Card'
import { PAISES, OBJETIVOS, DIAS_PAGAMENTO } from '@/lib/finance/types'
import type { Currency } from '@/lib/finance/money'
import { salvarPerfil, type PerfilData } from './actions'

const CAMPO_SOMENTE_LEITURA =
  'rounded-control border border-line bg-field px-3.5 py-3 text-[13.5px] text-ink-soft'
const ROTULO = 'text-xs font-medium text-ink-soft'
const SELECT =
  'w-full rounded-control border border-field-line bg-field px-3.5 py-3 text-[13.5px] text-ink outline-none transition-colors focus:border-accent'

export function PerfilForm({
  email,
  moeda,
  inicial,
}: {
  email: string
  moeda: Currency
  inicial: PerfilData
}) {
  const router = useRouter()
  const [dados, setDados] = useState<PerfilData>(inicial)
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)
  const [enviando, setEnviando] = useState(false)

  function alterar<K extends keyof PerfilData>(campo: K, valor: PerfilData[K]) {
    setDados((atual) => ({ ...atual, [campo]: valor }))
    setSalvo(false)
  }

  async function onSubmit() {
    setErro(null)
    setSalvo(false)
    setEnviando(true)
    try {
      // O formulário manda os campos de salário mesmo desmarcado; quem
      // decide gravar nulo é a ação, que é a validação que vale.
      const resultado = await salvarPerfil(dados)
      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
      setSalvo(true)
      router.refresh()
    } catch {
      setErro('Não foi possível salvar agora. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Card>
      <CardTitle>Dados pessoais</CardTitle>

      <div className="mt-4.5 grid gap-4 sm:grid-cols-2">
        <Input
          label="Nome completo"
          value={dados.nome}
          onChange={(e) => alterar('nome', e.target.value)}
        />

        <div className="flex flex-col gap-1.5">
          <span className={ROTULO}>E-mail</span>
          <div className={CAMPO_SOMENTE_LEITURA}>{email}</div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className={ROTULO} htmlFor="perfil-pais">
            País
          </label>
          <select
            id="perfil-pais"
            className={SELECT}
            value={dados.pais}
            onChange={(e) => alterar('pais', e.target.value)}
          >
            {PAISES.map((pais) => (
              <option key={pais.code} value={pais.code}>
                {pais.flag} {pais.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className={ROTULO}>Moeda base</span>
          <div className={CAMPO_SOMENTE_LEITURA}>{moeda}</div>
          <span className="text-[11.5px] text-ink-faint">
            Trocar a moeda não converte os valores já registrados, só mudaria
            o símbolo — por isso ela é definida uma vez, no início.
          </span>
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label className={ROTULO} htmlFor="perfil-objetivo">
            Objetivo principal
          </label>
          <select
            id="perfil-objetivo"
            className={SELECT}
            value={dados.objetivo}
            onChange={(e) => alterar('objetivo', e.target.value as PerfilData['objetivo'])}
          >
            {OBJETIVOS.map((objetivo) => (
              <option key={objetivo.id} value={objetivo.id}>
                {objetivo.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="mt-5 flex cursor-pointer items-center gap-2.5 text-[13px] text-ink">
        <input
          type="checkbox"
          checked={dados.recebeSalarioFixo}
          onChange={(e) => alterar('recebeSalarioFixo', e.target.checked)}
          className="size-4 cursor-pointer accent-accent"
        />
        Recebo um salário fixo
      </label>

      {dados.recebeSalarioFixo && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Input
            label="Salário aproximado"
            value={dados.salarioAproximado}
            onChange={(e) => alterar('salarioAproximado', e.target.value)}
            placeholder="0,00"
          />
          <div className="flex flex-col gap-1.5">
            <label className={ROTULO} htmlFor="perfil-dia">
              Dia de pagamento
            </label>
            <select
              id="perfil-dia"
              className={SELECT}
              value={dados.diaPagamento}
              onChange={(e) => alterar('diaPagamento', e.target.value)}
            >
              <option value="">Prefiro não informar</option>
              {DIAS_PAGAMENTO.map((dia) => (
                <option key={dia} value={dia}>
                  {dia}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {erro && (
        <p role="alert" className="mt-4 text-[12.5px] text-danger">
          {erro}
        </p>
      )}
      {salvo && <p className="mt-4 text-[12.5px] text-ink-soft">Alterações salvas.</p>}

      <Button className="mt-5 self-start" onClick={onSubmit} disabled={enviando}>
        Salvar alterações
      </Button>
    </Card>
  )
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run "app/(app)/configuracoes/perfil/PerfilForm.test.tsx"`
Expected: PASS (5 testes)

- [ ] **Step 5: Create the page**

`app/(app)/configuracoes/perfil/page.tsx`:

```tsx
import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from '../../requireProfile'
import { formatMoney } from '@/lib/finance/money'
import { PerfilForm } from './PerfilForm'

export default async function PerfilSettingsPage() {
  const sessao = (await auth())!
  const userId = sessao.user!.id!

  const perfil = await requireProfile(userId, await getProfile(userId))

  return (
    <PerfilForm
      email={sessao.user!.email ?? ''}
      moeda={perfil.moedaBase}
      inicial={{
        nome: perfil.nome,
        pais: perfil.pais,
        objetivo: perfil.objetivo,
        recebeSalarioFixo: perfil.recebeSalarioFixo,
        // `formatMoney` e `parseMoney` fazem a volta completa: o símbolo e
        // os separadores que o primeiro escreve são justamente o que o
        // segundo limpa antes de converter.
        salarioAproximado:
          perfil.salarioAproximado === null
            ? ''
            : formatMoney(perfil.salarioAproximado, perfil.moedaBase),
        diaPagamento: perfil.diaPagamento ?? '',
      }}
    />
  )
}
```

- [ ] **Step 6: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)/configuracoes/perfil"
git commit -m "feat: adiciona o formulário de perfil em Configurações"
```

---

## Task 11: Server Action de troca de senha

**Files:**
- Create: `app/(app)/configuracoes/seguranca/actions.ts`
- Test: `app/(app)/configuracoes/seguranca/actions.test.ts`

**Interfaces:**
- Consumes: `findPasswordHash`, `updatePassword` (Task 4); `bcrypt`
- Produces:
  - `type SenhaData = { senhaAtual: string; novaSenha: string; confirmacao: string }`
  - `alterarSenha(data: SenhaData): Promise<ActionResult>`
  - Consumidos pela Task 12.

- [ ] **Step 1: Write the failing tests**

`app/(app)/configuracoes/seguranca/actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/users', () => ({
  findPasswordHash: vi.fn(),
  updatePassword: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))

import bcrypt from 'bcryptjs'
import { findPasswordHash, updatePassword } from '@/lib/db/users'
import { auth } from '@/lib/auth'
import { alterarSenha } from './actions'

let hashDaSenhaAtual: string

const VALIDO = {
  senhaAtual: 'senha-antiga-123',
  novaSenha: 'senha-nova-4567',
  confirmacao: 'senha-nova-4567',
}

beforeEach(async () => {
  vi.clearAllMocks()
  hashDaSenhaAtual = await bcrypt.hash('senha-antiga-123', 4)
  vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(findPasswordHash).mockResolvedValue(hashDaSenhaAtual)
  vi.mocked(updatePassword).mockResolvedValue({} as never)
})

describe('alterarSenha', () => {
  it('grava um hash novo, diferente da senha em texto', async () => {
    const result = await alterarSenha(VALIDO)

    expect(result).toEqual({ ok: true })
    const [userId, hashNovo] = vi.mocked(updatePassword).mock.calls[0]
    expect(userId).toBe('user-1')
    expect(hashNovo).not.toBe('senha-nova-4567')
    expect(await bcrypt.compare('senha-nova-4567', hashNovo)).toBe(true)
  })

  it('recusa senha atual errada', async () => {
    const result = await alterarSenha({ ...VALIDO, senhaAtual: 'chute-errado' })

    expect(result).toEqual({ ok: false, error: 'Senha atual incorreta.' })
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('recusa confirmação divergente', async () => {
    const result = await alterarSenha({ ...VALIDO, confirmacao: 'outra-coisa-9' })

    expect(result).toEqual({
      ok: false,
      error: 'A confirmação não confere com a nova senha.',
    })
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('recusa nova senha curta demais', async () => {
    const result = await alterarSenha({
      ...VALIDO,
      novaSenha: 'curta',
      confirmacao: 'curta',
    })

    expect(result).toEqual({
      ok: false,
      error: 'A nova senha precisa ter ao menos 8 caracteres.',
    })
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('recusa conta sem senha, mesmo com dados válidos', async () => {
    // Conta criada pelo Google. O formulário nem aparece nesse caso — esta
    // recusa é para a chamada direta à ação.
    vi.mocked(findPasswordHash).mockResolvedValue(null)

    const result = await alterarSenha(VALIDO)

    expect(result).toEqual({
      ok: false,
      error: 'Sua conta entra pelo Google e não tem senha para alterar.',
    })
    expect(updatePassword).not.toHaveBeenCalled()
  })

  it('recusa sem sessão', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const result = await alterarSenha(VALIDO)

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(findPasswordHash).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run "app/(app)/configuracoes/seguranca"`
Expected: FAIL — não existe `./actions`.

- [ ] **Step 3: Implement the action**

`app/(app)/configuracoes/seguranca/actions.ts`:

```ts
'use server'

import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { auth } from '@/lib/auth'
import { findPasswordHash, updatePassword } from '@/lib/db/users'

export type ActionResult = { ok: true } | { ok: false; error: string }

const senhaSchema = z
  .object({
    senhaAtual: z.string().min(1, { message: 'Informe sua senha atual.' }),
    novaSenha: z
      .string()
      .min(8, { message: 'A nova senha precisa ter ao menos 8 caracteres.' }),
    confirmacao: z.string(),
  })
  .refine((dados) => dados.novaSenha === dados.confirmacao, {
    message: 'A confirmação não confere com a nova senha.',
    path: ['confirmacao'],
  })

export type SenhaData = z.infer<typeof senhaSchema>

export async function alterarSenha(data: SenhaData): Promise<ActionResult> {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return { ok: false, error: 'Sessão expirada.' }

  const parsed = senhaSchema.safeParse(data)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const hashAtual = await findPasswordHash(userId)
  if (hashAtual === null) {
    return {
      ok: false,
      error: 'Sua conta entra pelo Google e não tem senha para alterar.',
    }
  }

  const confere = await bcrypt.compare(parsed.data.senhaAtual, hashAtual)
  if (!confere) return { ok: false, error: 'Senha atual incorreta.' }

  // Custo 12, o mesmo do cadastro em app/(auth)/actions.ts — dois custos
  // diferentes na mesma base é o tipo de divergência que ninguém percebe.
  await updatePassword(userId, await bcrypt.hash(parsed.data.novaSenha, 12))

  // A sessão é JWT: não há registro de sessão para invalidar, então trocar a
  // senha não derruba outros dispositivos. A tela não promete o contrário.
  return { ok: true }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run "app/(app)/configuracoes/seguranca"`
Expected: PASS (6 testes)

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/configuracoes/seguranca"
git commit -m "feat: adiciona a Server Action de troca de senha"
```

---

## Task 12: formulário e página de Segurança

**Files:**
- Create: `app/(app)/configuracoes/seguranca/SenhaForm.tsx`, `app/(app)/configuracoes/seguranca/page.tsx`
- Test: `app/(app)/configuracoes/seguranca/SenhaForm.test.tsx`

**Interfaces:**
- Consumes: `alterarSenha` (Task 11), `hasPassword` (Task 4), `BlocoFuturo` (Task 1)

- [ ] **Step 1: Write the failing tests**

`app/(app)/configuracoes/seguranca/SenhaForm.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('./actions', () => ({ alterarSenha: vi.fn() }))

import { alterarSenha } from './actions'
import { SenhaForm } from './SenhaForm'

function preencher(atual: string, nova: string, confirmacao: string) {
  fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: atual } })
  fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: nova } })
  fireEvent.change(screen.getByLabelText('Confirmar nova senha'), {
    target: { value: confirmacao },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(alterarSenha).mockResolvedValue({ ok: true })
})

describe('SenhaForm', () => {
  it('envia as três senhas', async () => {
    render(<SenhaForm />)

    preencher('senha-antiga-123', 'senha-nova-4567', 'senha-nova-4567')
    fireEvent.click(screen.getByRole('button', { name: 'Alterar senha' }))

    await waitFor(() =>
      expect(alterarSenha).toHaveBeenCalledWith({
        senhaAtual: 'senha-antiga-123',
        novaSenha: 'senha-nova-4567',
        confirmacao: 'senha-nova-4567',
      }),
    )
  })

  it('mostra o erro do servidor', async () => {
    vi.mocked(alterarSenha).mockResolvedValue({
      ok: false,
      error: 'Senha atual incorreta.',
    })
    render(<SenhaForm />)

    preencher('chute', 'senha-nova-4567', 'senha-nova-4567')
    fireEvent.click(screen.getByRole('button', { name: 'Alterar senha' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Senha atual incorreta.')
  })

  it('limpa os campos depois de trocar', async () => {
    render(<SenhaForm />)

    preencher('senha-antiga-123', 'senha-nova-4567', 'senha-nova-4567')
    fireEvent.click(screen.getByRole('button', { name: 'Alterar senha' }))

    // Senha em campo de formulário depois do sucesso é resíduo — some.
    await waitFor(() =>
      expect(screen.getByLabelText('Senha atual')).toHaveValue(''),
    )
    expect(await screen.findByText('Senha alterada.')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run "app/(app)/configuracoes/seguranca/SenhaForm.test.tsx"`
Expected: FAIL — não existe `./SenhaForm`.

- [ ] **Step 3: Create the form**

`app/(app)/configuracoes/seguranca/SenhaForm.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { alterarSenha } from './actions'

export function SenhaForm() {
  const [senhaAtual, setSenhaAtual] = useState('')
  const [novaSenha, setNovaSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [trocada, setTrocada] = useState(false)
  const [enviando, setEnviando] = useState(false)

  async function onSubmit() {
    setErro(null)
    setTrocada(false)
    setEnviando(true)
    try {
      const resultado = await alterarSenha({ senhaAtual, novaSenha, confirmacao })
      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
      setSenhaAtual('')
      setNovaSenha('')
      setConfirmacao('')
      setTrocada(true)
    } catch {
      setErro('Não foi possível alterar a senha agora. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Senha atual"
          type="password"
          value={senhaAtual}
          onChange={(e) => setSenhaAtual(e.target.value)}
        />
        <div className="hidden sm:block" />
        <Input
          label="Nova senha"
          type="password"
          value={novaSenha}
          onChange={(e) => setNovaSenha(e.target.value)}
        />
        <Input
          label="Confirmar nova senha"
          type="password"
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
        />
      </div>

      {erro && (
        <p role="alert" className="text-[12.5px] text-danger">
          {erro}
        </p>
      )}
      {trocada && <p className="text-[12.5px] text-ink-soft">Senha alterada.</p>}

      <Button className="self-start" onClick={onSubmit} disabled={enviando}>
        Alterar senha
      </Button>
    </div>
  )
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run "app/(app)/configuracoes/seguranca/SenhaForm.test.tsx"`
Expected: PASS (3 testes)

- [ ] **Step 5: Create the page**

`app/(app)/configuracoes/seguranca/page.tsx`:

```tsx
import { auth } from '@/lib/auth'
import { hasPassword } from '@/lib/db/users'
import { Card, CardTitle } from '@/components/ui/Card'
import { BlocoFuturo } from '@/components/layout/BlocoFuturo'
import { SenhaForm } from './SenhaForm'

/**
 * Quem decide o que renderizar é o servidor: conta criada por OAuth não tem
 * `passwordHash`, e mostrar um formulário de troca de senha para ela seria
 * um caminho que só falha no fim.
 */
export default async function SegurancaSettingsPage() {
  const sessao = (await auth())!
  const temSenha = await hasPassword(sessao.user!.id!)

  return (
    <>
      <Card>
        <CardTitle>Senha</CardTitle>
        {temSenha ? (
          <div className="mt-4">
            <SenhaForm />
          </div>
        ) : (
          <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
            Você entra no Echo pela sua conta do Google, então não há senha
            para alterar aqui. Sua senha é gerenciada pelo Google.
          </p>
        )}
      </Card>

      <BlocoFuturo
        titulo="Autenticação em duas etapas"
        descricao="Exigir um código extra além da senha ao entrar na conta."
      />
      <BlocoFuturo
        titulo="Login biométrico"
        descricao="Entrar com digital ou reconhecimento facial."
      />
      <BlocoFuturo
        titulo="Sessões ativas"
        descricao="Ver de quais dispositivos sua conta está conectada e encerrar sessões."
      />
    </>
  )
}
```

- [ ] **Step 6: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)/configuracoes/seguranca"
git commit -m "feat: adiciona a seção de Segurança com troca de senha"
```

---

## Task 13: Server Action de exclusão de conta

**Files:**
- Create: `app/(app)/configuracoes/privacidade/actions.ts`
- Test: `app/(app)/configuracoes/privacidade/actions.test.ts`

**Interfaces:**
- Consumes: `deleteUser` (Task 4), `auth`, `signOut`
- Produces: `excluirConta(confirmacao: string): Promise<ActionResult>` — consumido pela Task 14

- [ ] **Step 1: Write the failing tests**

`app/(app)/configuracoes/privacidade/actions.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/users', () => ({ deleteUser: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn(), signOut: vi.fn() }))

import { deleteUser } from '@/lib/db/users'
import { auth, signOut } from '@/lib/auth'
import { excluirConta } from './actions'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(auth).mockResolvedValue({
    user: { id: 'user-1', email: 'rafael@exemplo.com' },
  } as never)
  vi.mocked(deleteUser).mockResolvedValue({} as never)
  vi.mocked(signOut).mockResolvedValue(undefined as never)
})

describe('excluirConta', () => {
  it('apaga o usuário e só então desloga', async () => {
    const ordem: string[] = []
    vi.mocked(deleteUser).mockImplementation(async () => {
      ordem.push('delete')
      return {} as never
    })
    vi.mocked(signOut).mockImplementation(async () => {
      ordem.push('signOut')
      return undefined as never
    })

    await excluirConta('rafael@exemplo.com')

    expect(deleteUser).toHaveBeenCalledWith('user-1')
    // Invertida, a ação perderia a sessão antes de saber quem apagar.
    expect(ordem).toEqual(['delete', 'signOut'])
  })

  it('aceita o e-mail com espaços e caixa diferente', async () => {
    await excluirConta('  RAFAEL@Exemplo.com ')

    expect(deleteUser).toHaveBeenCalledWith('user-1')
  })

  it('recusa confirmação divergente', async () => {
    const result = await excluirConta('outro@exemplo.com')

    expect(result).toEqual({
      ok: false,
      error: 'Digite seu e-mail exatamente como aparece acima.',
    })
    expect(deleteUser).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })

  it('recusa confirmação vazia', async () => {
    const result = await excluirConta('')

    expect(result).toEqual({
      ok: false,
      error: 'Digite seu e-mail exatamente como aparece acima.',
    })
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it('recusa sem sessão', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const result = await excluirConta('rafael@exemplo.com')

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(deleteUser).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run "app/(app)/configuracoes/privacidade"`
Expected: FAIL — não existe `./actions`.

- [ ] **Step 3: Implement the action**

`app/(app)/configuracoes/privacidade/actions.ts`:

```ts
'use server'

import { auth, signOut } from '@/lib/auth'
import { deleteUser } from '@/lib/db/users'

export type ActionResult = { ok: true } | { ok: false; error: string }

export async function excluirConta(confirmacao: string): Promise<ActionResult> {
  const session = await auth()
  const userId = session?.user?.id
  const email = session?.user?.email
  if (!userId || !email) return { ok: false, error: 'Sessão expirada.' }

  // O modal já compara antes de habilitar o botão, mas a validação que vale
  // é esta: uma chamada direta à ação não passa pelo modal.
  if (confirmacao.trim().toLowerCase() !== email.toLowerCase()) {
    return { ok: false, error: 'Digite seu e-mail exatamente como aparece acima.' }
  }

  // Apagar antes de deslogar. O cascade do schema leva contas, cartões,
  // transações, metas, orçamentos, regras e importações junto.
  await deleteUser(userId)

  // `signOut` redireciona: em produção, o `return` abaixo não é alcançado —
  // ele existe para satisfazer o tipo de retorno.
  await signOut({ redirectTo: '/login' })
  return { ok: true }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run "app/(app)/configuracoes/privacidade"`
Expected: PASS (5 testes)

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/configuracoes/privacidade"
git commit -m "feat: adiciona a Server Action de exclusão de conta"
```

---

## Task 14: modal e página de Privacidade e Dados

**Files:**
- Create: `app/(app)/configuracoes/privacidade/ExcluirContaModal.tsx`, `app/(app)/configuracoes/privacidade/page.tsx`
- Test: `app/(app)/configuracoes/privacidade/ExcluirContaModal.test.tsx`

**Interfaces:**
- Consumes: `excluirConta` (Task 13)
- Produces: `ExcluirContaModal({ email }: { email: string })` — o botão que abre o modal vive dentro do próprio componente

- [ ] **Step 1: Write the failing tests**

`app/(app)/configuracoes/privacidade/ExcluirContaModal.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('./actions', () => ({ excluirConta: vi.fn() }))

import { excluirConta } from './actions'
import { ExcluirContaModal } from './ExcluirContaModal'

function abrir() {
  render(<ExcluirContaModal email="rafael@exemplo.com" />)
  fireEvent.click(screen.getByRole('button', { name: 'Excluir conta' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(excluirConta).mockResolvedValue({ ok: true })
})

describe('ExcluirContaModal', () => {
  it('começa fechado', () => {
    render(<ExcluirContaModal email="rafael@exemplo.com" />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('mantém a confirmação desabilitada enquanto o e-mail não confere', () => {
    abrir()

    const confirmar = screen.getByRole('button', { name: 'Excluir minha conta' })
    expect(confirmar).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Digite seu e-mail para confirmar'), {
      target: { value: 'rafael@' },
    })
    expect(confirmar).toBeDisabled()
  })

  it('habilita e envia quando o e-mail confere', async () => {
    abrir()

    fireEvent.change(screen.getByLabelText('Digite seu e-mail para confirmar'), {
      target: { value: 'rafael@exemplo.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }))

    await waitFor(() =>
      expect(excluirConta).toHaveBeenCalledWith('rafael@exemplo.com'),
    )
  })

  it('fecha ao cancelar sem chamar a ação', () => {
    abrir()

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(excluirConta).not.toHaveBeenCalled()
  })

  it('mostra o erro do servidor sem fechar', async () => {
    vi.mocked(excluirConta).mockResolvedValue({
      ok: false,
      error: 'Sessão expirada.',
    })
    abrir()

    fireEvent.change(screen.getByLabelText('Digite seu e-mail para confirmar'), {
      target: { value: 'rafael@exemplo.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Sessão expirada.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run "app/(app)/configuracoes/privacidade/ExcluirContaModal.test.tsx"`
Expected: FAIL — não existe `./ExcluirContaModal`.

- [ ] **Step 3: Create the modal**

`app/(app)/configuracoes/privacidade/ExcluirContaModal.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { excluirConta } from './actions'

/**
 * Confirmação por digitação do e-mail. O botão desabilitado é conveniência —
 * a verificação que protege é a do servidor, que compara com o e-mail da
 * sessão.
 */
export function ExcluirContaModal({ email }: { email: string }) {
  const [aberto, setAberto] = useState(false)
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const confere = confirmacao.trim().toLowerCase() === email.toLowerCase()

  function fechar() {
    setConfirmacao('')
    setErro(null)
    setAberto(false)
  }

  async function onConfirmar() {
    setErro(null)
    setEnviando(true)
    try {
      // Em caso de sucesso a ação desloga e redireciona, então não há nada a
      // fazer aqui depois — só o caminho de erro volta.
      const resultado = await excluirConta(confirmacao)
      if (!resultado.ok) setErro(resultado.error)
    } catch {
      setErro('Não foi possível excluir a conta agora. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        className="border-danger px-4 py-2.5 text-[12.5px] text-danger"
        onClick={() => setAberto(true)}
      >
        Excluir conta
      </Button>

      {aberto && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-5">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Excluir conta"
            className="flex w-full max-w-100 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
          >
            <div className="text-base font-bold text-ink-strong">Excluir conta</div>
            <p className="text-[13px] leading-relaxed text-ink-soft">
              Isto apaga permanentemente seu perfil, contas, cartões,
              transações, metas, orçamentos e importações. Não dá para
              desfazer. Se quiser guardar uma cópia, exporte seus dados antes.
            </p>

            <Input
              label="Digite seu e-mail para confirmar"
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.target.value)}
              placeholder={email}
            />

            {erro && (
              <p role="alert" className="text-[12.5px] text-danger">
                {erro}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="secondary" className="px-4 py-2.5 text-[13px]" onClick={fechar}>
                Cancelar
              </Button>
              <Button
                className="bg-danger px-4 py-2.5 text-[13px] shadow-none hover:not-disabled:bg-danger"
                disabled={!confere || enviando}
                onClick={onConfirmar}
              >
                Excluir minha conta
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run "app/(app)/configuracoes/privacidade/ExcluirContaModal.test.tsx"`
Expected: PASS (5 testes)

- [ ] **Step 5: Create the page**

`app/(app)/configuracoes/privacidade/page.tsx`:

```tsx
import { auth } from '@/lib/auth'
import { Card, CardTitle } from '@/components/ui/Card'
import { ExcluirContaModal } from './ExcluirContaModal'

export default async function PrivacidadeSettingsPage() {
  const sessao = (await auth())!
  const email = sessao.user!.email ?? ''

  return (
    <>
      <Card>
        <CardTitle>Seus dados</CardTitle>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
          Baixe um arquivo com tudo o que o Echo guarda sobre você: perfil,
          contas, cartões, transações, parcelas, orçamentos, metas, regras e
          importações. Segredos de acesso, como sua senha, não vão no arquivo.
        </p>
        <a
          href="/api/configuracoes/export"
          className="mt-4 inline-block rounded-control border border-line px-4 py-2.5 text-[12.5px] font-semibold text-ink transition-colors hover:border-accent"
        >
          Exportar meus dados
        </a>
      </Card>

      <Card className="border-danger">
        <CardTitle>Excluir conta</CardTitle>
        <p className="mt-3 mb-4 text-[13px] leading-relaxed text-ink-soft">
          Remove permanentemente seus dados. Esta ação não pode ser desfeita.
        </p>
        <ExcluirContaModal email={email} />
      </Card>
    </>
  )
}
```

- [ ] **Step 6: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)/configuracoes/privacidade"
git commit -m "feat: adiciona a seção de Privacidade e Dados"
```

---

## Task 15: Route Handler da exportação

**Files:**
- Create: `app/api/configuracoes/export/route.ts`

**Interfaces:**
- Consumes: `exportUserData` (Task 5), `auth`, `todayLocal`

- [ ] **Step 1: Check the Next docs for Route Handlers**

Leia o guia de Route Handlers em `node_modules/next/dist/docs/`. Confirme a assinatura de `GET` e como devolver uma resposta com corpo de texto e cabeçalhos próprios nesta versão. `app/api/relatorios/export/route.ts` é o exemplo já funcionando no projeto — siga a forma dele.

- [ ] **Step 2: Create the route**

`app/api/configuracoes/export/route.ts`:

```ts
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { exportUserData } from '@/lib/db/userData'
import { todayLocal } from '@/lib/utils/todayLocal'

/**
 * Route Handler, e não Server Action, porque o resultado é um arquivo para
 * download — mesma razão que a exportação CSV de /relatorios registrou.
 *
 * Diferente daquela, aqui o recorte é a conta inteira, não o mês corrente: é
 * "meus dados", não um relatório.
 */
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Sessão expirada.' }, { status: 401 })
  }

  const dados = await exportUserData(session.user.id)
  const fileName = `echo-dados-${todayLocal().toISOString().slice(0, 10)}.json`

  // Indentado: o arquivo existe para ser lido por uma pessoa, não só por uma
  // máquina. Conta vazia devolve 200 com as listas vazias — arquivo válido,
  // mesma decisão que o CSV do mês já tomou.
  return new NextResponse(JSON.stringify(dados, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    },
  })
}
```

- [ ] **Step 3: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add app/api/configuracoes
git commit -m "feat: adiciona o Route Handler de exportação de dados"
```

---

## Task 16: "Meu perfil" ganha destino

**Files:**
- Modify: `components/layout/CabecalhoPagina.tsx`

**Interfaces:**
- Consumes: a rota `/configuracoes/perfil` (Task 10)

- [ ] **Step 1: Replace the disabled button with a link**

Em `components/layout/CabecalhoPagina.tsx`, troque o `<button disabled>` de "Meu perfil" por:

```tsx
                <Link
                  href="/configuracoes/perfil"
                  onClick={() => setMenuAberto(false)}
                  className={`${ITEM_MENU} ${ITEM_MENU_ATIVO}`}
                >
                  Meu perfil
                </Link>
```

- [ ] **Step 2: Update the component comment**

O comentário de bloco do componente afirma que "Meu perfil" e "Ajuda e suporte" não têm destino. Só o segundo continua verdade:

```tsx
/**
 * Cabeçalho repetido em todas as telas do shell autenticado, replicando o
 * cluster tema/menu-de-usuário do design (claude.ai/design, "Dashboard v2").
 * "Ajuda e suporte" não tem destino ainda — mesmo padrão já usado no login
 * com Apple e no "+ Conectar conta": desabilitado com tooltip "Em breve", em
 * vez de link morto ou item omitido.
 */
```

Se `ITEM_MENU_DESABILITADO` continuar em uso por "Ajuda e suporte", mantenha a constante.

- [ ] **Step 3: Run the whole unit suite**

Run: `npm test`
Expected: os testes que não dependem de Postgres passam. Nenhum teste afirma hoje que "Meu perfil" está desabilitado — `CabecalhoPagina` não tem arquivo de teste próprio, e a única outra menção no repositório é o comentário do Step 2. Se algo quebrar aqui, é regressão de verdade, não expectativa desatualizada.

- [ ] **Step 4: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add components/layout/CabecalhoPagina.tsx
git commit -m "feat: aponta Meu perfil para /configuracoes/perfil"
```

---

## Task 17: E2E da tela

**Files:**
- Create: `e2e/configuracoes.spec.ts`

**Interfaces:**
- Consumes: tudo acima, pelo navegador

- [ ] **Step 1: Write the E2E spec**

`e2e/configuracoes.spec.ts`:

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
  return `teste-config-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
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

test('/configuracoes abre no Perfil', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())

  await page.goto('/configuracoes')

  await expect(page).toHaveURL('/configuracoes/perfil')
  await expect(page.getByRole('link', { name: 'Perfil' })).toHaveAttribute(
    'aria-current',
    'page',
  )
})

test('editar o nome reflete no cabeçalho', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())
  await page.goto('/configuracoes/perfil')

  await page.getByLabel('Nome completo').fill('Rafael Silva')
  await page.getByRole('button', { name: 'Salvar alterações' }).click()

  await expect(page.getByText('Alterações salvas.')).toBeVisible()

  await page.goto('/dashboard')
  // O nome aparece na saudação do Dashboard e no rodapé da Sidebar.
  await expect(page.getByText('Rafael Silva').first()).toBeVisible()
})

test('escolher o tema escuro marca o elemento raiz', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())
  await page.goto('/configuracoes/aparencia')

  await page.getByRole('button', { name: 'Escuro' }).click()

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('as seções sem dono aparecem desabilitadas', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())
  await page.goto('/configuracoes/notificacoes')

  const bloco = page.getByRole('group', { name: 'Notificações push' })
  await expect(bloco).toBeVisible()
  await expect(bloco).toHaveAttribute('aria-disabled', 'true')
})

test('a exportação devolve um arquivo JSON com os dados', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  // `page.request` compartilha os cookies da sessão do navegador.
  const resposta = await page.request.get('/api/configuracoes/export')

  expect(resposta.status()).toBe(200)
  expect(resposta.headers()['content-disposition']).toContain('attachment')
  expect(resposta.headers()['content-disposition']).toContain('echo-dados-')

  const dados = await resposta.json()
  expect(dados.perfil.nome).toBe('Rafael')
  expect(dados.transacoes).toEqual([])
  // O arquivo não pode carregar segredo de autenticação nenhum.
  expect(JSON.stringify(dados)).not.toContain('passwordHash')
})

test('excluir a conta apaga o usuário e cai no login', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)
  await page.goto('/configuracoes/privacidade')

  await page.getByRole('button', { name: 'Excluir conta' }).click()
  await page.getByLabel('Digite seu e-mail para confirmar').fill(email)
  await page.getByRole('button', { name: 'Excluir minha conta' }).click()

  await expect(page).toHaveURL('/login')
  expect(await prisma.user.findUnique({ where: { email } })).toBeNull()
})
```

- [ ] **Step 2: Run the E2E suite**

Run: `npx playwright test e2e/configuracoes.spec.ts`
Expected: PASS (6 testes). Requer `docker compose up -d` e o banco `echo_test` migrado — ver README.

- [ ] **Step 3: Commit**

```bash
git add e2e/configuracoes.spec.ts
git commit -m "test: adiciona E2E da tela de Configurações"
```

---

## Fechamento

- [ ] **Step 1: Run everything**

Run: `npm run typecheck && npm run lint && npm test && npx playwright test`
Expected: tudo verde. Se algum `lib/db/*.test.ts` falhar por conexão, suba o Postgres (`docker compose up -d`) antes de concluir — falha de conexão não é resultado.

- [ ] **Step 2: Confirm no placeholder is left behind**

Run: `grep -rn "EmConstrucao" app/`
Expected: só `components/layout/EmConstrucao.tsx` aparece como definição, sem nenhum uso em `app/`. Se o componente ficou sem uso nenhum, **deixe o arquivo onde está** e anote no commit final: removê-lo é decisão separada, e ele é o padrão documentado do projeto para telas futuras.

- [ ] **Step 3: Check the acceptance table from the spec**

Abra a seção 7 do spec ("O conjunto: o que cada conta vê") e confira as quatro linhas manualmente no app rodando (`npm run dev`): conta com senha e com salário fixo, conta com senha sem salário fixo, conta pelo Google e conta recém-criada. Qualquer divergência entre a tela e a tabela significa que uma das duas está errada, e a discrepância precisa ser resolvida antes do merge.

Para a linha do Google, você precisa de uma conta OAuth de verdade ou de um `UPDATE users SET "passwordHash" = NULL` no `echo_test` — o caminho do banco é aceitável, já que o que está sob teste é o que a tela faz com `hasPassword` falso.
