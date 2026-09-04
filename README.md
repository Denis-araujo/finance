# Echo

Echo é um copiloto financeiro: entenda seu dinheiro, antecipe o que vem e
decida melhor. Construído com Next.js 16 (App Router), TypeScript, Tailwind
v4, PostgreSQL + Prisma 7 e Auth.js v5.

## Pré-requisitos

- Node.js 20+
- Docker (para o Postgres local via `docker compose`)

## Como rodar o projeto

```bash
git clone <url-do-repositório>
cd echo
npm install
```

O `npm install` já roda `prisma generate` automaticamente (hook
`postinstall`), então o `@prisma/client` fica pronto sem passo manual.

### 1. Variáveis de ambiente

```bash
cp .env.example .env
```

Gere o `AUTH_SECRET`:

```bash
openssl rand -base64 33
```

Cole o valor gerado em `AUTH_SECRET` no `.env`.

> `npx auth secret` também gera um segredo e escreve direto no `.env`, mas em
> alguns ambientes o `npx` resolve para um pacote `auth` diferente do CLI do
> Auth.js — se isso acontecer, prefira o `openssl` acima e confirme o valor
> manualmente.

### 2. Banco de dados

Suba o Postgres local:

```bash
docker compose up -d
```

Aplique as migrations:

```bash
npm run db:migrate
```

### 3. Criar seu usuário

A tela de login não oferece cadastro — a conta nasce por script:

```bash
npm run db:create-user -- voce@exemplo.com sua-senha-aqui
```

Depois entre em `/login` com esse e-mail e senha; o onboarding roda no
primeiro acesso. A senha vai por argumento e fica no histórico do shell:
em uso pessoal isso é aceitável, mas troque-a pela tela de Configurações
se o histórico for compartilhado.

### 4. Rodar o app

```bash
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000).

## Scripts úteis

| Script                | O que faz                                             |
| --------------------- | ------------------------------------------------------ |
| `npm run dev`         | Sobe o servidor de desenvolvimento                      |
| `npm run build`       | Build de produção                                       |
| `npm run typecheck`   | Checagem de tipos (`tsc --noEmit`)                      |
| `npm run lint`        | ESLint                                                  |
| `npm test`            | Testes unitários/integração (Vitest)                    |
| `npm run test:e2e`    | Testes end-to-end (Playwright)                          |
| `npm run db:migrate`  | Aplica migrations do Prisma em desenvolvimento          |
| `npm run db:create-user` | Cria um usuário com e-mail e senha (`-- <email> <senha>`) |
| `npm run db:studio`   | Abre o Prisma Studio para inspecionar o banco           |

### Testes end-to-end

`npm run test:e2e` sobe o servidor de desenvolvimento apontando para um banco
separado (`echo_test`, no mesmo Postgres local) — isso evita que os cadastros
criados pelos testes poluam o banco `echo` usado no dia a dia. Antes da
primeira execução, crie o banco de testes e aplique as migrations nele:

```bash
docker compose exec db psql -U echo -d echo -c "CREATE DATABASE echo_test OWNER echo;"
DATABASE_URL="postgresql://echo:echo_local@localhost:5432/echo_test?schema=public" npx prisma migrate deploy
```

## Estrutura

- `app/` — rotas e Server Actions (App Router)
- `lib/db/` — único ponto de acesso ao Prisma; queries ficam aqui, não em
  Server Actions ou componentes
- `lib/auth.ts` — configuração do Auth.js
- `prisma/` — schema e migrations
- `e2e/` — testes Playwright
