# Login sem cadastro Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deixar a tela de login só com e-mail e senha — sem a aba "Criar conta", sem "Continuar com Google" e sem "Continuar com Apple" — sem trancar o app para fora, criando antes o caminho de criação de conta que hoje não existe.

**Architecture:** A ordem é o ponto do plano. Primeiro nasce `scripts/create-user.ts`, a única porta de entrada depois da mudança. Depois o E2E para de criar conta pela interface e passa a criá-la direto no banco, através de um helper compartilhado que substitui oito cópias idênticas do mesmo `signUpAndOnboard`. Só no fim os três blocos saem do `LoginForm.tsx`. A cada task a suíte fica verde; em nenhum momento existe um estado intermediário em que ninguém consegue entrar no app.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript strict, Prisma 7, Auth.js v5, bcryptjs, Zod, Vitest + Testing Library, Playwright, tsx. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md` — a decisão está em "Restrições e premissas" (linhas datadas de 2026-09-04), o pré-requisito em "Pré-requisito aberto pela revisão de 2026-09-04", e o efeito colateral em Configurações está em `docs/superpowers/specs/2026-08-08-configuracoes-design.md`, seções 5 e 7.

## Global Constraints

- **Antes de escrever qualquer código, leia o guia relevante em `node_modules/next/dist/docs/`.** Esta versão do Next tem mudanças de API em relação ao que você "lembra". É exigência do `AGENTS.md` do projeto.
- **Idioma:** todo texto que o usuário lê (interface, rótulos, rotas, mensagens de erro do script) em português. Comentários em português. Identificadores em **inglês por padrão**, e em **português quando nomeiam um conceito que o próprio produto chama em português**. `scripts/create-user.ts` e `createUserWithPassword` ficam em inglês, como `lib/db/user.ts` e `prisma/seed.ts` ao lado; os helpers de E2E ficam em português (`criarUsuario`, `entrar`, `concluirOnboarding`), acompanhando os `cadastrarEOnboardar` e `semearConta` que já existem em `e2e/`.
- **Esta mudança é de front.** O provider `Google` em `lib/auth/index.ts:45` e a Server Action `cadastrar` em `app/(auth)/actions.ts` **continuam no código, intocados**, junto com `app/(auth)/actions.test.ts`. Decisão do dono do projeto em 2026-09-04: sai o botão, não o provider. Apagar qualquer um dos dois é reprovação de review.
- **O ramo do cartão "acesso pelo Google"** em `app/(app)/configuracoes/seguranca/page.tsx` também fica. Ele deixa de ser alcançável pela interface, e é isso que o spec de Configurações registra — não é código morto a remover.
- **Custo do bcrypt é 12**, em todo lugar que cria senha. É o custo de `app/(auth)/actions.ts:33`, e o provider Credentials compara contra ele.
- **Nenhuma dependência nova no `package.json`.** `@testing-library/user-event` NÃO está instalado — use `fireEvent` do `@testing-library/react`.
- **Nenhuma migration.** O schema não muda.
- TypeScript `strict`. Sem `any` implícito, sem `@ts-ignore` sem comentário justificando.
- Componentes nunca chamam Prisma direto — passam por `lib/db/`. **Exceção que já é prática do projeto:** `prisma/seed.ts` e os specs de `e2e/` falam com o Prisma direto, porque são ferramentas fora do app. O helper novo de E2E segue essa mesma exceção.
- Os testes de integração exigem `docker compose up -d` e o banco `echo_test` migrado. Falha de conexão não é resultado — suba o Postgres e rode de novo.

---

## Estrutura de arquivos

```
scripts/
  create-user.ts            create-user.test.ts     novo — a porta de entrada

prisma/
  seed.ts                   (modificar) mensagem de erro aponta pro script

e2e/helpers/
  conta.ts                  novo — substitui 8 cópias de signUpAndOnboard

e2e/
  configuracoes.spec.ts     cartoes.spec.ts         dashboard-relatorios.spec.ts
  importacao.spec.ts        metas.spec.ts           norte.spec.ts
  nucleo-financeiro.spec.ts sessao.spec.ts          (modificar) usam o helper
  onboarding.spec.ts        (modificar) entra em vez de se cadastrar

app/(auth)/login/
  LoginForm.tsx             (modificar) só e-mail e senha
  LoginForm.test.tsx        novo — trava o que não pode voltar

README.md                   (modificar) o passo de criar usuário
package.json                (modificar) script db:create-user
```

O helper de E2E vive em `e2e/helpers/` e não em `e2e/` raiz porque o `testDir` do `playwright.config.ts` é `./e2e`: um arquivo `conta.ts` solto ali é lido como spec sem testes e o runner reclama. Subpasta resolve, e agrupa o que for helper no futuro.

---

## Task 1: O script que cria conta

Esta é a task que destrava todas as outras. Enquanto ela não existir, remover a aba de cadastro tranca o app.

**Files:**
- Create: `scripts/create-user.ts`
- Create: `scripts/create-user.test.ts`
- Modify: `package.json` — bloco `"scripts"`
- Modify: `prisma/seed.ts:11-15` — a mensagem de erro
- Modify: `README.md` — passo novo e a tabela de scripts

**Interfaces:**
- Consumes: `findUserByEmail(email: string)` e `createUser(data: { email: string; passwordHash: string })` de `lib/db/user.ts` (já existem, não mexa neles); `prisma` de `lib/db/client.ts`.
- Produces: `createUserWithPassword(email: string, password: string): Promise<User>` exportada de `scripts/create-user.ts`. Devolve o registro do Prisma, então `.id` e `.email` estão disponíveis. Lança `Error` com mensagem em português quando recusa.

- [ ] **Step 1: Make sure `tsx` is actually installed**

Run: `ls -d node_modules/tsx`
Expected: o diretório existe. Ele está no `package.json` (`^4.23.1`) e no `package-lock.json`, mas em 2026-09-04 estava **ausente do `node_modules` local** — o que quebra tanto `npm run db:seed` (o `prisma.config.ts` roda `tsx prisma/seed.ts`) quanto o script desta task. Se faltar:

```bash
npm install
```

O lock já tem a entrada, então isso restaura o pacote sem mexer no `package-lock.json`. Confirme com `git status` que o lock não mudou.

- [ ] **Step 2: Write the failing test**

Crie `scripts/create-user.test.ts`:

```ts
import { describe, it, expect, afterAll } from 'vitest'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { createUserWithPassword } from './create-user'

// Teste de integração: bate no Postgres de verdade (echo_test), mesma
// técnica de lib/db/users.test.ts. Requer `docker compose up -d`.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

// Junta os ids conforme são criados em vez de apagar por prefixo de e-mail:
// os testes rodam em paralelo com outros arquivos no mesmo banco, e um
// deleteMany por padrão de e-mail pode levar junto o usuário de outro teste.
const criados: string[] = []

function emailUnico() {
  return `create-user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: criados } } })
  await prisma.$disconnect()
})

describe('createUserWithPassword (integração)', () => {
  it('cria o usuário guardando um hash, nunca a senha em texto', async () => {
    const email = emailUnico()
    const criado = await createUserWithPassword(email, 'senha-de-teste-123')
    criados.push(criado.id)

    const gravado = await prisma.user.findUniqueOrThrow({ where: { id: criado.id } })
    expect(gravado.email).toBe(email)
    expect(gravado.passwordHash).not.toBe('senha-de-teste-123')
    expect(await bcrypt.compare('senha-de-teste-123', gravado.passwordHash!)).toBe(true)
  })

  // O custo tem que bater com o de app/(auth)/actions.ts: é contra esse hash
  // que o provider Credentials compara no login.
  it('usa custo 12, o mesmo da Server Action de cadastro', async () => {
    const criado = await createUserWithPassword(emailUnico(), 'senha-de-teste-123')
    criados.push(criado.id)

    const gravado = await prisma.user.findUniqueOrThrow({ where: { id: criado.id } })
    expect(gravado.passwordHash).toMatch(/^\$2[aby]\$12\$/)
  })

  it('recusa e-mail já cadastrado', async () => {
    const email = emailUnico()
    const criado = await createUserWithPassword(email, 'senha-de-teste-123')
    criados.push(criado.id)

    await expect(createUserWithPassword(email, 'outra-senha-123')).rejects.toThrow(
      `Já existe um usuário com o e-mail ${email}.`,
    )
  })

  it('recusa senha curta demais', async () => {
    await expect(createUserWithPassword(emailUnico(), 'curta')).rejects.toThrow(
      'A senha precisa ter ao menos 8 caracteres.',
    )
  })

  it('recusa e-mail inválido', async () => {
    await expect(createUserWithPassword('nao-e-email', 'senha-de-teste-123')).rejects.toThrow(
      'E-mail inválido.',
    )
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run scripts/create-user.test.ts`
Expected: FAIL — "Failed to resolve import './create-user'". Se falhar com erro de conexão ao Postgres, suba o banco (`docker compose up -d`) antes de seguir: erro de conexão não conta como o vermelho do TDD.

- [ ] **Step 4: Write the script**

Crie `scripts/create-user.ts`:

```ts
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { findUserByEmail, createUser } from '../lib/db/user'
import { prisma } from '../lib/db/client'

/**
 * Cria conta fora da interface.
 *
 * A tela de login deixou de oferecer cadastro em 2026-09-04 (ver o spec da
 * Fundação), e o `prisma/seed.ts` nunca criou usuário — ele exige um e-mail
 * já existente para semear dados nele. Sem este script não há como entrar
 * no app.
 *
 * A validação e o custo do bcrypt são os mesmos da Server Action `cadastrar`
 * (`app/(auth)/actions.ts`), que continua no código: as duas portas precisam
 * produzir exatamente o mesmo registro, senão o login aceita conta criada
 * por uma e recusa a da outra.
 */
const schema = z.object({
  email: z.string().email({ message: 'E-mail inválido.' }),
  password: z
    .string()
    .min(8, { message: 'A senha precisa ter ao menos 8 caracteres.' }),
})

export async function createUserWithPassword(email: string, password: string) {
  const parsed = schema.safeParse({ email, password })
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0].message)
  }

  const existente = await findUserByEmail(parsed.data.email)
  if (existente) {
    throw new Error(`Já existe um usuário com o e-mail ${parsed.data.email}.`)
  }

  return createUser({
    email: parsed.data.email,
    passwordHash: await bcrypt.hash(parsed.data.password, 12),
  })
}

async function main() {
  const [email, password] = process.argv.slice(2)
  if (!email || !password) {
    throw new Error('Uso: npm run db:create-user -- <email> <senha>')
  }

  const user = await createUserWithPassword(email, password)
  console.log(
    `Usuário criado: ${user.email} (${user.id}). Entre em /login e complete o onboarding.`,
  )
}

// Só roda como CLI quando o arquivo é o ponto de entrada do processo. Sem
// esta guarda, `main()` dispararia quando o teste importa a função, lendo
// process.argv do vitest e explodindo no "Uso:".
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
    .catch((erro: unknown) => {
      console.error(erro instanceof Error ? erro.message : erro)
      process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run scripts/create-user.test.ts`
Expected: PASS, 5 testes.

- [ ] **Step 6: Wire the npm script**

Em `package.json`, no bloco `"scripts"`, logo depois de `"db:seed"`:

```json
    "db:create-user": "tsx scripts/create-user.ts",
```

- [ ] **Step 7: Run the CLI for real**

O teste importa a função e nunca exercita a guarda do `import.meta.url` — se ela estiver errada, o comando não faz nada e nenhum teste percebe. A guarda foi verificada com o `tsx` 4.23 antes deste plano ser escrito (`process.argv[1]` e `fileURLToPath(import.meta.url)` batem, mesmo com o script invocado por caminho relativo como o npm script faz), mas verificado uma vez não é verificado no seu ambiente. Rode de verdade, contra o banco de desenvolvimento:

```bash
npm run db:create-user -- verificacao-cli@exemplo.com senha-de-teste-123
```

Expected: imprime `Usuário criado: verificacao-cli@exemplo.com (c...)` e o processo **encerra sozinho**. Se ficar pendurado, o `.finally(() => prisma.$disconnect())` não está sendo alcançado. Rode de novo com o mesmo e-mail e confirme que agora imprime `Já existe um usuário com o e-mail verificacao-cli@exemplo.com.` e sai com código 1 (`echo $?`).

Depois apague o usuário de verificação:

```bash
docker compose exec -T db psql -U echo -d echo -c "DELETE FROM users WHERE email = 'verificacao-cli@exemplo.com';"
```

- [ ] **Step 8: Point the seed error message at the script**

Em `prisma/seed.ts`, troque a mensagem que manda o usuário se cadastrar no app — o cadastro está saindo da interface, e deixá-la ali manda o leitor para uma tela que não existe mais.

De:

```ts
    throw new Error(
      `Nenhum usuário encontrado com o e-mail ${email}. Cadastre-se e complete o onboarding no app antes de rodar o seed.`,
    )
```

Para:

```ts
    throw new Error(
      `Nenhum usuário encontrado com o e-mail ${email}. Crie a conta com "npm run db:create-user -- ${email} <senha>" e complete o onboarding no app antes de rodar o seed.`,
    )
```

- [ ] **Step 9: Update the README**

Em `README.md`, a seção "### 3. Rodar o app" vira "### 4. Rodar o app", e entra antes dela:

````markdown
### 3. Criar seu usuário

A tela de login não oferece cadastro — a conta nasce por script:

```bash
npm run db:create-user -- voce@exemplo.com sua-senha-aqui
```

Depois entre em `/login` com esse e-mail e senha; o onboarding roda no
primeiro acesso. A senha vai por argumento e fica no histórico do shell:
em uso pessoal isso é aceitável, mas troque-a pela tela de Configurações
se o histórico for compartilhado.
````

E na tabela "Scripts úteis", depois da linha de `npm run db:migrate`:

```markdown
| `npm run db:create-user` | Cria um usuário com e-mail e senha (`-- <email> <senha>`) |
```

- [ ] **Step 10: Run the affected suites**

Run: `npm run typecheck && npm run lint && npx vitest run scripts/`
Expected: tudo verde.

- [ ] **Step 11: Commit**

```bash
git add scripts/create-user.ts scripts/create-user.test.ts package.json prisma/seed.ts README.md
git commit -m "feat: adiciona o script de criação de usuário"
```

---

## Task 2: Helper de E2E, provado em um spec

Oito specs têm a mesma `signUpAndOnboard` copiada — byte a byte igual, mudando só o nome e, em dois deles, uma asserção a menos. Esta task cria o helper compartilhado e converte **um** spec, para provar que o caminho novo (criar no banco → entrar → onboarding) funciona antes de replicá-lo em sete lugares.

**Files:**
- Create: `e2e/helpers/conta.ts`
- Modify: `e2e/configuracoes.spec.ts:1-36` — imports e a helper local

**Interfaces:**
- Consumes: nada das tasks anteriores. Fala com o Prisma direto, como os specs já fazem.
- Produces, de `e2e/helpers/conta.ts`:
  - `SENHA_PADRAO: string`
  - `emailUnico(prefixo?: string): string`
  - `criarUsuario(email: string, senha?: string): Promise<User>`
  - `entrar(page: Page, email: string, senha?: string): Promise<void>`
  - `concluirOnboarding(page: Page, nome?: string): Promise<void>`
  - `entrarComContaNova(page: Page, email?: string): Promise<string>` — devolve o e-mail usado

- [ ] **Step 1: Read the Next docs on redirects**

O caminho novo depende de um redirect que o fluxo antigo não exercitava: o `LoginForm` faz `router.push('/dashboard')`, e o `requireProfile` de `app/(app)/requireProfile.ts:29` responde com `redirect('/boas-vindas')` para quem ainda não concluiu o onboarding. Antes, o cadastro empurrava direto para `/boas-vindas` e esse redirect nunca acontecia no E2E.

Leia o guia de `redirect` em `node_modules/next/dist/docs/` antes de escrever o helper, e confirme como o App Router desta versão responde a um `redirect()` de Server Component alcançado por navegação de cliente.

- [ ] **Step 2: Write the helper**

Crie `e2e/helpers/conta.ts`:

```ts
import { expect, type Page } from '@playwright/test'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

export const SENHA_PADRAO = 'senha-de-teste-123'

/**
 * E-mail único por execução — o banco recusa duplicados. O sufixo aleatório
 * importa: só `Date.now()` colide quando dois testes começam no mesmo
 * milissegundo, o que acontece com workers em paralelo.
 */
export function emailUnico(prefixo = 'teste') {
  return `${prefixo}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

/**
 * Cria a conta direto no banco. A tela de login deixou de oferecer cadastro
 * em 2026-09-04, então o E2E não tem mais como criar usuário pela interface.
 *
 * O custo 12 não é decoração: é contra esse hash que o provider Credentials
 * compara em `lib/auth/index.ts`. Gerar com outro custo faz o login falhar
 * com "E-mail ou senha incorretos" e o teste morrer longe da causa.
 */
export async function criarUsuario(email: string, senha = SENHA_PADRAO) {
  return prisma.user.create({
    data: { email, passwordHash: await bcrypt.hash(senha, 12) },
  })
}

export async function entrar(page: Page, email: string, senha = SENHA_PADRAO) {
  await page.goto('/login')
  await page.getByPlaceholder('seu@email.com').fill(email)
  await page.getByPlaceholder('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

/**
 * Percorre o onboarding com renda variável — a configuração que os oito
 * specs de área usavam. Quem precisa de salário fixo faz os passos na mão
 * (`e2e/onboarding.spec.ts`), porque ali o fluxo é o assunto do teste.
 */
export async function concluirOnboarding(page: Page, nome = 'Rafael') {
  await expect(page).toHaveURL('/boas-vindas')
  await page.getByRole('link', { name: 'Vamos te conhecer' }).click()
  await page.getByPlaceholder('Seu nome').fill(nome)
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'R$ BRL' }).click()
  await page.getByRole('button', { name: '🇧🇷 Brasil' }).click()
  await page.getByRole('button', { name: 'Organizar meus gastos' }).click()
  await page.getByRole('button', { name: 'Não, é variável' }).click()
  await page.getByRole('button', { name: 'Prefiro fazer isso depois' }).click()
  await page.getByRole('button', { name: 'Ir para o Dashboard' }).click()
  await expect(page).toHaveURL('/dashboard')
}

/** O que os specs de área realmente querem: conta nova, logada, no Dashboard. */
export async function entrarComContaNova(page: Page, email = emailUnico()) {
  await criarUsuario(email)
  await entrar(page, email)
  await concluirOnboarding(page)
  return email
}
```

- [ ] **Step 3: Convert `e2e/configuracoes.spec.ts`**

Apague a `signUpAndOnboard` local (linhas 15-33) e a `uniqueEmail` local (linhas 11-13). O `PrismaClient` local **fica**: o spec usa `prisma` nos testes de exportação e exclusão.

Troque o topo do arquivo por:

```ts
import { test, expect } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { emailUnico, entrarComContaNova } from './helpers/conta'
```

Note que `type Page` sai do import — sem a helper local, o arquivo não nomeia mais o tipo.

Depois substitua cada chamada:
- `await signUpAndOnboard(page, uniqueEmail())` → `await entrarComContaNova(page)`
- `await signUpAndOnboard(page, email)` → `await entrarComContaNova(page, email)`
- `const email = uniqueEmail()` → `const email = emailUnico('teste-config')`

- [ ] **Step 4: Run the converted spec**

Run: `npx playwright test e2e/configuracoes.spec.ts`
Expected: 6 passed.

Se `concluirOnboarding` falhar logo na primeira asserção com "expected /boas-vindas, received /dashboard", o redirect do `requireProfile` está chegando depois do que o Playwright observou — nesse caso troque a asserção por `await page.waitForURL('/boas-vindas')`, que espera a navegação em vez de amostrar a URL atual. Registre no commit qual das duas ficou.

- [ ] **Step 5: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: verde. Um `Page` ou `expect` importado e não usado aparece aqui.

- [ ] **Step 6: Commit**

```bash
git add e2e/helpers/conta.ts e2e/configuracoes.spec.ts
git commit -m "test: cria conta pelo banco em vez da tela de cadastro"
```

---

## Task 3: Os outros sete specs de área

Mesma conversão da Task 2, replicada. Nenhum deles muda de comportamento: continuam com conta nova, renda variável, nome "Rafael", terminando no Dashboard.

**Files:**
- Modify: `e2e/cartoes.spec.ts`, `e2e/dashboard-relatorios.spec.ts`, `e2e/importacao.spec.ts`, `e2e/metas.spec.ts`, `e2e/norte.spec.ts`, `e2e/nucleo-financeiro.spec.ts`, `e2e/sessao.spec.ts`

**Interfaces:**
- Consumes: `emailUnico`, `entrarComContaNova` de `e2e/helpers/conta.ts` (Task 2).
- Produces: nada.

- [ ] **Step 1: Convert the five specs that use `signUpAndOnboard`**

Em `e2e/cartoes.spec.ts`, `e2e/dashboard-relatorios.spec.ts`, `e2e/metas.spec.ts`, `e2e/norte.spec.ts` e `e2e/sessao.spec.ts`:

1. Apague a função `signUpAndOnboard` e a função local de e-mail único (`uniqueEmail` ou `emailUnico`, conforme o arquivo).
2. Adicione `import { emailUnico, entrarComContaNova } from './helpers/conta'`.
3. Troque `await signUpAndOnboard(page, X)` por `await entrarComContaNova(page, X)`, e `await signUpAndOnboard(page, uniqueEmail())` por `await entrarComContaNova(page)`.
4. Troque as chamadas restantes de `uniqueEmail()` por `emailUnico()`.
5. Remova de `import { test, expect, type Page }` o `type Page` se o arquivo não usar mais o tipo, e o `expect` se não restar nenhuma asserção própria (nos cinco, `expect` continua em uso).

`e2e/metas.spec.ts` é o único sem `PrismaClient`: ele não semeia nada. Depois da conversão o import de Playwright dele fica `import { test, expect } from '@playwright/test'`.

Nos outros quatro o `PrismaClient` local **fica** — todos semeiam dados.

A conversão inteira, num arquivo, é isto. Antes:

```ts
import { test, expect, type Page } from '@playwright/test'

function uniqueEmail() {
  return `teste-metas-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

async function signUpAndOnboard(page: Page, email: string) {
  await page.goto('/login')
  await page.getByRole('tab', { name: 'Criar conta' }).click()
  // …mais 15 linhas idênticas às dos outros sete specs
}

test('cria a primeira meta e registra um aporte', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)
```

Depois:

```ts
import { test, expect } from '@playwright/test'
import { emailUnico, entrarComContaNova } from './helpers/conta'

test('cria a primeira meta e registra um aporte', async ({ page }) => {
  const email = emailUnico('teste-metas')
  await entrarComContaNova(page, email)
```

O corpo dos testes não muda em nenhum dos sete arquivos — só o preâmbulo.

- [ ] **Step 2: Convert the two specs that use `cadastrarEOnboardar`**

Em `e2e/importacao.spec.ts` e `e2e/nucleo-financeiro.spec.ts`, a helper tem outro nome e não asserta `/boas-vindas`. A conversão é a mesma:

1. Apague `cadastrarEOnboardar` e a função local de e-mail único.
2. Adicione `import { emailUnico, entrarComContaNova } from './helpers/conta'`.
3. Troque `await cadastrarEOnboardar(page, X)` por `await entrarComContaNova(page, X)`.
4. Troque as chamadas de e-mail único pela `emailUnico()` importada.

Os dois passam a assertar `/boas-vindas` no meio do caminho, porque `concluirOnboarding` faz isso. É ganho, não regressão: é exatamente a asserção que os outros cinco já tinham.

- [ ] **Step 3: Confirm nothing still creates an account through the UI**

Run: `grep -rn "Criar conta" e2e/`
Expected: só `e2e/onboarding.spec.ts` aparece — é a Task 4.

- [ ] **Step 4: Run the whole E2E suite**

Run: `npx playwright test`
Expected: 27 passed. Nenhum teste some e nenhum novo aparece: a conversão é de caminho, não de cobertura.

- [ ] **Step 5: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: verde. Imports órfãos de `type Page` aparecem aqui.

- [ ] **Step 6: Commit**

```bash
git add e2e/
git commit -m "test: converte os sete specs restantes para o helper de conta"
```

---

## Task 4: O spec do onboarding

`e2e/onboarding.spec.ts` é o único cujo assunto incluía o cadastro. Os dois testes continuam existindo e continuam cobrindo o onboarding inteiro — o que muda é como a conta chega até a primeira tela.

**Files:**
- Modify: `e2e/onboarding.spec.ts` — inteiro

**Interfaces:**
- Consumes: `criarUsuario`, `entrar`, `emailUnico` de `e2e/helpers/conta.ts` (Task 2).
- Produces: nada.

- [ ] **Step 1: Rewrite the file**

Substitua `e2e/onboarding.spec.ts` inteiro por:

```ts
import { test, expect, type Page } from '@playwright/test'
import { criarUsuario, entrar, emailUnico } from './helpers/conta'

/**
 * O cadastro saiu da tela de login em 2026-09-04, então a conta nasce no
 * banco e o teste entra por e-mail e senha. O onboarding continua sendo o
 * assunto: `requireProfile` manda quem ainda não o concluiu para
 * `/boas-vindas`, e é ali que os dois testes começam.
 */
async function entrarComContaSemPerfil(page: Page) {
  const email = emailUnico('onboarding')
  await criarUsuario(email)
  await entrar(page, email)
}

test('onboarding completo com salário fixo', async ({ page }) => {
  await entrarComContaSemPerfil(page)

  // Espera a navegação explicitamente antes de olhar o conteúdo. Sem isto,
  // um login que falha produz "elemento não encontrado" na asserção
  // seguinte, sem dizer onde a página realmente parou; com isto a mensagem
  // mostra a URL de fato ("esperava /boas-vindas, recebeu /login").
  await expect(page).toHaveURL('/boas-vindas')

  // Busca pelo papel de heading, não por texto solto: o route announcer do
  // Next (`<div id="__next-route-announcer__">`) repete o título da página
  // durante a navegação, e um getByText casa com os dois — falha
  // intermitente de strict mode, dependendo do timing.
  await expect(
    page.getByRole('heading', { name: 'Isto não é um app de controle de gastos.' }),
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
  await entrarComContaSemPerfil(page)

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

O nome do primeiro teste perde o "cadastro e" — ele não cobre mais cadastro nenhum, e um nome que promete o que o teste não faz é pior do que nenhum nome.

- [ ] **Step 2: Run the spec**

Run: `npx playwright test e2e/onboarding.spec.ts`
Expected: 2 passed.

- [ ] **Step 3: Confirm the UI is now unused by tests**

Run: `grep -rn "Criar conta" e2e/`
Expected: nenhuma saída. Nada no E2E depende mais da aba de cadastro — a remoção da Task 5 fica segura.

- [ ] **Step 4: Commit**

```bash
git add e2e/onboarding.spec.ts
git commit -m "test: entra por e-mail e senha no spec de onboarding"
```

---

## Task 5: A tela de login

Com o script criando conta e o E2E independente da aba, os três blocos saem.

**Files:**
- Create: `app/(auth)/login/LoginForm.test.tsx`
- Modify: `app/(auth)/login/LoginForm.tsx` — inteiro

**Interfaces:**
- Consumes: nada das tasks anteriores.
- Produces: nada. `LoginForm` continua sendo exportada com a mesma assinatura (sem props) e `app/(auth)/login/page.tsx` não muda.

- [ ] **Step 1: Write the failing test**

Crie `app/(auth)/login/LoginForm.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const signIn = vi.fn()
const push = vi.fn()

vi.mock('next-auth/react', () => ({
  signIn: (...args: unknown[]) => signIn(...args),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

import { LoginForm } from './LoginForm'

beforeEach(() => {
  vi.clearAllMocks()
  signIn.mockResolvedValue({ error: undefined })
})

function preencherEEntrar(email = 'rafael@exemplo.com', senha = 'senha-de-teste-123') {
  fireEvent.change(screen.getByPlaceholderText('seu@email.com'), {
    target: { value: email },
  })
  fireEvent.change(screen.getByPlaceholderText('Senha'), {
    target: { value: senha },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
}

describe('LoginForm', () => {
  // Os três testes abaixo travam a decisão de 2026-09-04. O design em
  // `Primeiro Acesso.dc.html` ainda mostra os três blocos, então quem
  // reimplementar a tela a partir do design vai tentar devolvê-los — é
  // aqui que isso é barrado.
  it('não oferece criar conta', () => {
    render(<LoginForm />)

    expect(screen.queryByRole('tab', { name: 'Criar conta' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Criar conta grátis' }),
    ).not.toBeInTheDocument()
  })

  it('não oferece Google nem Apple', () => {
    render(<LoginForm />)

    expect(screen.queryByRole('button', { name: /Google/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Apple/ })).not.toBeInTheDocument()
  })

  it('não mostra o divisor que separava os dois caminhos', () => {
    render(<LoginForm />)

    expect(screen.queryByText('ou com e-mail')).not.toBeInTheDocument()
  })

  it('entra com e-mail e senha', async () => {
    render(<LoginForm />)
    preencherEEntrar()

    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith('credentials', {
        email: 'rafael@exemplo.com',
        password: 'senha-de-teste-123',
        redirect: false,
      }),
    )
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'))
  })

  it('mostra o erro de credencial errada', async () => {
    signIn.mockResolvedValue({ error: 'CredentialsSignin' })
    render(<LoginForm />)
    preencherEEntrar('rafael@exemplo.com', 'senha-errada-123')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'E-mail ou senha incorretos.',
    )
    expect(push).not.toHaveBeenCalled()
  })

  it('mostra mensagem genérica quando o signIn explode', async () => {
    signIn.mockRejectedValue(new Error('rede caiu'))
    render(<LoginForm />)
    preencherEEntrar()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível concluir agora. Tente novamente.',
    )
  })
})
```

Se os três últimos testes falharem porque a `action` do `<form>` não dispara no jsdom, submeta o formulário direto em vez de clicar no botão — troque a última linha de `preencherEEntrar` por:

```tsx
  fireEvent.submit(screen.getByRole('button', { name: 'Entrar' }).closest('form')!)
```

Os dois caminhos exercitam o mesmo `onSubmit`; o clique é preferível por ser o que o usuário faz, e só troque se o jsdom não cooperar.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run "app/(auth)/login/LoginForm.test.tsx"`
Expected: FAIL — os três primeiros testes acham a aba "Criar conta", os botões de Google e Apple e o texto "ou com e-mail", que ainda estão lá.

- [ ] **Step 3: Rewrite `LoginForm.tsx`**

Substitua `app/(auth)/login/LoginForm.tsx` inteiro por:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

/**
 * Só e-mail e senha. A aba "Criar conta" e os botões de Google e Apple
 * saíram em 2026-09-04 (ver o spec da Fundação): a conta nasce por
 * `npm run db:create-user`. O provider Google continua configurado em
 * `lib/auth/index.ts` e a Server Action `cadastrar` continua em
 * `app/(auth)/actions.ts` — o que saiu foi a porta de entrada, não o
 * suporte.
 */
export function LoginForm() {
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, startTransition] = useTransition()
  const router = useRouter()

  async function onSubmit(formData: FormData) {
    setErro(null)

    // O try/catch existe porque `signIn` pode lançar (rede caindo, 500 do
    // endpoint de auth). Sem ele a rejeição some silenciosamente e o
    // usuário fica olhando o formulário sem navegação e sem mensagem — sem
    // nenhuma pista do que aconteceu.
    try {
      const login = await signIn('credentials', {
        email: formData.get('email'),
        password: formData.get('password'),
        redirect: false,
      })

      if (login?.error) {
        setErro('E-mail ou senha incorretos.')
        return
      }

      router.push('/dashboard')
    } catch {
      setErro('Não foi possível concluir agora. Tente novamente.')
    }
  }

  return (
    <div className="rounded-hero border border-line bg-surface px-8 py-9 shadow-hero">
      <div className="mb-6 text-center">
        <div className="text-[19px] font-bold tracking-[-0.015em] text-ink-strong">
          Bem-vindo de volta
        </div>
        <div className="mt-1.5 text-[13px] text-ink-soft">
          Continue de onde parou
        </div>
      </div>

      {/*
        A callback é async e aguardada: com `void onSubmit(fd)` a transição
        encerrava na hora, `pendente` voltava a false com a requisição ainda
        em voo, e o botão reabilitava — dando para enviar duas vezes.
      */}
      <form action={(fd) => startTransition(async () => { await onSubmit(fd) })}>
        <div className="flex flex-col gap-2.5">
          <Input
            type="email"
            name="email"
            label="E-mail"
            placeholder="seu@email.com"
            autoComplete="email"
            required
          />
          <Input
            type="password"
            name="password"
            label="Senha"
            placeholder="Senha"
            autoComplete="current-password"
            required
          />
        </div>

        {erro && (
          <div role="alert" className="mt-3 text-center text-[12.5px] text-danger">
            {erro}
          </div>
        )}

        <Button type="submit" fullWidth disabled={pendente} className="mt-4.5">
          {pendente ? 'Aguarde…' : 'Entrar'}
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

Saíram: o import de `cn` (só a `classeAba` usava), o import de `cadastrar`, o tipo `Aba`, o estado `aba`, `trocarAba`, `isSignup`, a barra de abas, os dois botões de OAuth e o divisor "ou com e-mail". O `autoComplete` da senha deixa de ser condicional: sem cadastro, é sempre `current-password`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run "app/(auth)/login/LoginForm.test.tsx"`
Expected: PASS, 6 testes.

- [ ] **Step 5: Confirm the server side was left alone**

Run: `grep -n "Google" lib/auth/index.ts && grep -n "export async function cadastrar" "app/(auth)/actions.ts"`
Expected: as duas linhas aparecem. Se alguma sumiu, a Global Constraint foi violada — restaure antes de commitar.

- [ ] **Step 6: Run everything that touches auth**

Run: `npm run typecheck && npm run lint && npx vitest run "app/(auth)"`
Expected: verde, com `actions.test.ts` (que testa `cadastrar`) ainda passando.

- [ ] **Step 7: Commit**

```bash
git add "app/(auth)/login/LoginForm.tsx" "app/(auth)/login/LoginForm.test.tsx"
git commit -m "feat: deixa o login só com e-mail e senha"
```

---

## Fechamento

- [ ] **Step 1: Run everything**

Run: `npm run typecheck && npm run lint && npm test && npx playwright test`
Expected: tudo verde — **27 testes de E2E**, exatamente os mesmos de antes: esta mudança troca como a conta chega ao teste, não o que cada teste cobre. Uma contagem diferente significa que algum teste sumiu na conversão. No Vitest, a contagem sobe com os cinco de `scripts/create-user.test.ts` e os seis de `LoginForm.test.tsx`. Se algum teste de integração falhar por conexão, suba o Postgres (`docker compose up -d`) antes de concluir — falha de conexão não é resultado.

- [ ] **Step 2: Walk the real path once, from zero**

O E2E cria usuário pelo Prisma, não pelo script — então o caminho que o dono do projeto vai usar de verdade nunca foi exercitado ponta a ponta. Faça uma vez, contra o banco de desenvolvimento:

```bash
npm run db:create-user -- fechamento@exemplo.com senha-de-teste-123
npm run dev
```

Em `/login`: confirme que não há aba "Criar conta", nem "Continuar com Google", nem "Continuar com Apple", nem o divisor "ou com e-mail". Entre com `fechamento@exemplo.com` / `senha-de-teste-123`, confirme que cai em `/boas-vindas`, complete o onboarding e chegue ao Dashboard. Depois:

```bash
docker compose exec -T db psql -U echo -d echo -c "DELETE FROM users WHERE email = 'fechamento@exemplo.com';"
```

- [ ] **Step 3: Confirm the seed still guides someone who is lost**

Run: `npx prisma db seed -- nao-existe@exemplo.com`
Expected: falha citando `npm run db:create-user`, não a tela de cadastro que não existe mais.

- [ ] **Step 4: Check the spec against what was built**

Abra `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md` na seção "Pré-requisito aberto pela revisão de 2026-09-04" e confirme que ela agora descreve algo pronto. Se o script tiver ficado diferente do que ela promete — outro nome, outro comando, outro contrato — a spec é que precisa ser corrigida, no mesmo commit, seguindo a prática do projeto de que o documento descreve a realidade.

---

## Notas para quem revisar

**O que esta mudança deliberadamente não faz:**

- Não remove o provider `Google` de `lib/auth/index.ts`, nem a Server Action `cadastrar`, nem o teste dela. Decisão explícita do dono do projeto: sai o botão, não o suporte.
- Não remove o ramo do cartão "seu acesso é pelo Google" em `app/(app)/configuracoes/seguranca/page.tsx`. Ele fica inalcançável pela interface e continua valendo como defesa para conta OAuth criada por script — apagá-lo agora significaria reescrevê-lo quando o botão voltar.
- Não cria tela de cadastro em outra rota. A conta nasce por script, e é só.
- Não mexe no onboarding. Ele continua obrigatório e continua sendo o que preenche o `UserProfile`.

**O risco concentrado:** o único caminho novo de verdade é `router.push('/dashboard')` seguido do `redirect('/boas-vindas')` do `requireProfile`. Antes, o cadastro empurrava direto para `/boas-vindas`. É por isso que a Task 2 converte um spec só e roda, em vez de converter os nove de uma vez.
