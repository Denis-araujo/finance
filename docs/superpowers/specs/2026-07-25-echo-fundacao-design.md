# Echo — Copiloto financeiro: arquitetura e fundação

**Data:** 2026-07-25
**Status:** Aprovado (design)
**Escopo deste documento:** decisões estruturais válidas para o projeto inteiro + especificação do sub-projeto 0 (Fundação).

---

## 1. Contexto

**Echo** é um copiloto financeiro pessoal com IA. A premissa, retirada da própria tela de boas-vindas do design: não é um app de controle de gastos — é um produto que entende o dinheiro do usuário, antecipa o que vem pela frente e ajuda a decidir o que fazer com ele.

O design existe e está completo em [Claude Design — "Copiloto financeiro com IA"](https://claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782), com as telas: `Primeiro Acesso`, `Dashboard`, `Dashboard v2` e `Design System`. O design é a fonte de verdade visual e de fluxo; este documento define como implementá-lo.

### Restrições e premissas

| Item | Decisão | Origem |
|---|---|---|
| Público | Uso pessoal / privado | Definido pelo usuário |
| Entrada de dados | Import manual (CSV/OFX) + lançamento manual | Definido pelo usuário |
| Open Finance / conexão bancária real | **Fora de escopo.** As telas existem no design, ficam inativas | Definido pelo usuário |
| Módulo de IA (Norte) | Decisão adiada — arquitetura precisa mantê-lo plugável | Definido pelo usuário |
| App mobile | Sem plano concreto. Manter a porta aberta, sem pagar custo antecipado | Definido pelo usuário |
| Linguagem | TypeScript | Definido pelo usuário |
| Criação de conta | **Sem interface.** Contas nascem por seed ou script; a tela de login não oferece cadastro | Definido pelo usuário, 2026-09-04 |
| Google e Apple no login | **Fora da interface por ora.** O provider Google segue configurado no Auth.js, apenas sem porta de entrada | Definido pelo usuário, 2026-09-04 |

---

## 2. Decomposição em sub-projetos

O produto completo é grande demais para uma única spec ou plano de implementação. Cada sub-projeto abaixo recebe seu próprio ciclo spec → plano → implementação.

| # | Sub-projeto | Conteúdo | Depende de |
|---|---|---|---|
| 0 | **Fundação** | Setup (Next.js, Prisma, Auth.js), schema base, shell da UI, design tokens, autenticação, onboarding | — |
| 1 | **Núcleo financeiro** | Contas, categorias, transações (CRUD, filtros, busca) | 0 |
| 2 | **Importação** | Upload CSV/OFX, parsing, revisão, categorização automática, regras | 1 |
| 3 | **Dashboard e relatórios** | Agregações, gráficos, comparativos temporais, exportação | 1, 2 |
| 4 | **Cartões e faturas** | Limites, faturas, parcelas futuras, insights de cartão | 1 |
| 5 | **Metas e planejamento** | Metas, orçamentos/limites por categoria, projeções | 1, 3 |
| 6 | **Norte (copiloto)** | Insights, planos de ação, simulações de cenário | 3, 4, 5 |

O Norte fica por último por dois motivos: depende de dados históricos consolidados para produzir qualquer coisa útil, e a decisão sobre sua implementação (LLM vs. regras determinísticas) ainda está em aberto.

Configurações não é um sub-projeto isolado — cada área entrega suas próprias configurações junto com a funcionalidade.

---

## 3. Stack

| Camada | Escolha | Justificativa |
|---|---|---|
| Framework | **Next.js (App Router) + TypeScript** | Frontend e backend em um projeto. Os Route Handlers já são a API que um app mobile consumiria no futuro |
| Banco | **PostgreSQL** (Neon ou Supabase) | Relacional é o modelo natural do domínio; free tier cobre uso pessoal |
| ORM | **Prisma** | Schema tipado, migrations, integração direta com TypeScript |
| Autenticação | **Auth.js (NextAuth)** | Cobre e-mail/senha + Google + Apple, que era o que o design de Primeiro Acesso mostrava. Desde 2026-09-04 a interface expõe só e-mail e senha — ver Restrições e premissas |
| Testes | **Vitest** + **Playwright** | Unitário/integração e os poucos fluxos E2E que valem |
| Deploy | **Vercel** | Zero-config para Next.js |

### Alternativas consideradas e descartadas

**Frontend e backend separados (dois serviços).** Descartado: separação de responsabilidades é uma propriedade da organização do código, não da quantidade de processos. Dois deploys adicionam CORS, dupla configuração de ambiente, sessão cruzando origem e sincronização manual de tipos — custos reais sem um problema concreto que os justifique hoje.

**Monorepo com `apps/web` + `apps/api`.** Descartado por ora: é um meio-termo defensável, mas ainda são dois processos e dois deploys, mais o tooling de monorepo a manter. Como o app mobile não tem plano concreto, o custo é antecipado. A estrutura interna definida na seção 4 torna essa migração um refactor localizado no dia em que houver necessidade real.

---

## 4. Arquitetura

```
finance-base/
  app/
    (auth)/            login (o cadastro saiu da interface em 2026-09-04)
    (onboarding)/      fluxo de primeiro acesso
    (app)/             shell autenticado
      dashboard/  transacoes/  contas/  cartoes/
      metas/  relatorios/  importacoes/  norte/  configuracoes/
    api/               Route Handlers
  lib/
    db/                cliente Prisma + queries. Único lugar que fala com o banco
    finance/           regras de negócio puras. Sem I/O, sem React
    import/            parsers CSV/OFX + motor de categorização
    copilot/           interface do Norte. Sem implementação por ora
    auth/              configuração Auth.js
  components/
    ui/                primitivos do design system Echo
    <domínio>/         componentes por área
  prisma/
    schema.prisma
  docs/superpowers/specs/
```

### A regra que sustenta a arquitetura

**`lib/finance/` não importa React nem Prisma.** Contém funções puras sobre tipos de domínio: cálculo de saldo, projeção de fluxo de caixa, fechamento de fatura, geração de parcelas, progresso de meta.

Três consequências diretas:

1. A lógica financeira é testável sem banco e sem browser — testes rápidos, sem mocks.
2. Um bug de cálculo tem um único lugar possível para morar.
3. Extrair um backend separado no futuro é mover pastas, não reescrever regras.

### Fronteiras entre camadas

- Componentes **nunca** chamam Prisma diretamente. Passam por `lib/db/`.
- `lib/db/` **não** contém regra de negócio. Só busca e persiste.
- Server Actions orquestram: validam, chamam `lib/finance/`, persistem por `lib/db/`, revalidam cache.

---

## 5. Modelo de dados

### Entidades

**User** — gerenciado pelo Auth.js (contas OAuth, sessões, credenciais).

**UserProfile** — dados coletados no onboarding: `nome`, `país`, `moedaBase`, `objetivo` (economizar | organizar | dívidas | investir | cartões), `recebeSalarioFixo`, `salarioAproximado`, `diaPagamento`.

**Account** — conta bancária: `nome`, `instituicao`, `tipo` (corrente | poupança | investimento | carteira), `moeda`, `saldoAtual`.

**CreditCard** — vinculado a uma `Account`: `nome`, `limite`, `diaFechamento`, `diaVencimento`, `bandeira`.

**Category** — `nome`, `icone`, `cor`, `tipo` (receita | despesa), `parentId` opcional para hierarquia.

**Transaction** — `data`, `valor`, `descricao`, `tipo` (receita | despesa | transferência), `accountId` **ou** `creditCardId`, `categoryId`, `status` (confirmada | pendente de revisão), `origem` (manual | importada), `importId` opcional, `installmentId` opcional, `transferId` opcional (ver decisão 5).

**Installment** — compra parcelada: `valorTotal`, `numeroParcelas`, `parcelaAtual`, `descricao`, `creditCardId`. Gera as `Transaction` futuras.

**Budget** — limite mensal por categoria: `categoryId`, `valorMensal`, `mesReferencia`.

**Goal** — meta: `nome`, `valorAlvo`, `valorAtual`, `prazo`, `icone`.

**CategoryRule** — regra automática de categorização: `padraoDescricao`, `categoryId`, `ativa`.

**Import** — `nomeArquivo`, `formato`, `status`, `totalLinhas`, `totalImportadas`, `totalRevisao`, `criadoEm`. Agrupa as `Transaction` que originou.

Toda entidade de domínio tem `userId`, com índice. Mesmo sendo uso pessoal, isolar por usuário desde o início evita uma migration dolorosa depois.

### Decisões estruturais

**1. Valores monetários como inteiros em centavos (`Int`), nunca ponto flutuante.**
Float acumula erro de arredondamento; em dinheiro isso produz divergências que aparecem tarde e são caras de rastrear. Um helper em `lib/finance/money.ts` centraliza parsing, formatação e aritmética. Limite de `Int` (~21 milhões em reais) é folgado para o caso de uso; se algum dia não for, `BigInt` é uma migration simples.

**2. Sem conversão de câmbio na v1.**
Cada `Account` tem sua moeda e é exibida nela. Consolidação multi-moeda exigiria API de cotação, histórico de taxas e decisão sobre qual data usar em cada agregação — complexidade significativa para um usuário que provavelmente opera em uma moeda só. O campo `moeda` já existe no schema, então habilitar isso depois não quebra dados existentes.

**3. `Transaction` pertence a uma conta OU a um cartão, nunca aos dois.**
Garantido por constraint no banco (`CHECK`), não só por validação na aplicação. Ambiguidade entre "afeta saldo" e "entra na fatura" é a origem clássica de erro em apps financeiros.

**5. Transferência é modelada como um par de transações ligadas, não como transação única.**
Uma transferência entre contas gera duas `Transaction` — uma saída na origem e uma entrada no destino — unidas por um `transferId` compartilhado. Isso mantém a regra 3 intacta (cada transação continua pertencendo a exatamente uma conta) e faz o saldo de cada conta ser correto isoladamente. Transferências são excluídas das agregações de receita e despesa, senão inflariam ambas artificialmente.

**4. Transações importadas nascem como `pendente de revisão`.**
Nunca são gravadas como confirmadas direto do parser. O usuário revisa e confirma. Dado sujo silencioso é pior do que erro visível.

---

## 6. Fluxo de dados

**Leitura.** Server Components buscam via `lib/db/` sem passar por HTTP. Componentes interativos (filtros, gráficos com hover) recebem dados como props e gerenciam apenas estado de UI no cliente.

**Escrita.** Server Actions para ações do próprio app. O caminho é sempre:

```
Server Action → valida entrada (zod) → chama regra em lib/finance/
              → persiste via lib/db/ → revalida cache da rota
```

**Route Handlers (`app/api/`).** Reservados para o que precisa ser endpoint HTTP de verdade: upload de arquivo na importação, exportação de PDF/Excel e, no futuro, consumo por app mobile. Operações já cobertas por Server Actions não são duplicadas em API — seria manutenção dobrada sem consumidor.

**Fluxo da importação** (o mais delicado, detalhado no sub-projeto 2):

```
upload → parse no servidor → transações em status "pendente de revisão"
       → aplicação das CategoryRule → usuário revisa e corrige
       → confirmação → gravação definitiva em transação de banco única
```

---

## 7. Tratamento de erros

| Categoria | Tratamento |
|---|---|
| **Validação** (entrada inválida do usuário) | Schema zod na fronteira, mensagem no campo. Nunca chega em `lib/finance/` |
| **Domínio esperado** (formato não suportado, conta inválida, limite inconsistente) | Resultado tipado `{ ok: false, error }` retornado da Server Action, não exceção. UI mostra mensagem específica e acionável |
| **Inesperado** (banco fora, bug) | `error.tsx` por segmento de rota. Mensagem genérica ao usuário, log completo no servidor. Nunca vazar stack trace ou detalhe de query |

**Atomicidade.** Nenhuma operação financeira pode ser parcialmente aplicada. Importar um lote de transações ou confirmar um parcelamento acontece dentro de uma transação de banco: ou tudo entra, ou nada entra.

---

## 8. Estratégia de testes

| Alvo | Tipo | Cobertura pretendida |
|---|---|---|
| `lib/finance/` | Unitário (Vitest) | **Densa.** Toda regra financeira tem teste: saldo, projeção, fatura, parcelas, progresso de meta |
| `lib/import/` | Unitário com fixtures | Arquivos CSV/OFX reais, incluindo encoding, separador decimal com vírgula, datas BR, linhas malformadas |
| Server Actions | Integração contra Postgres de teste | Caminho feliz + regras de negócio (ex.: rejeitar transação com conta e cartão simultâneos) |
| UI | E2E (Playwright) | **Seletiva.** Apenas onboarding completo e fluxo de revisão de importação |

Sem meta numérica de cobertura — em projeto solo isso vira teatro. O critério é: **toda regra financeira tem teste.**

---

## 9. Sub-projeto 0 — Fundação (escopo detalhado)

### Entregáveis

1. **Setup** — Next.js + TypeScript, Prisma conectado ao Postgres, Vitest e Playwright configurados, lint/format.
2. **Schema inicial** — todas as entidades da seção 5 modeladas e migradas. Entidades de sub-projetos futuros entram agora para evitar migrations em cascata.
3. **Design system** — tokens extraídos do design (paleta em `oklch`, tipografia Inter, raios, sombras, espaçamentos) e primitivos em `components/ui/`. Suporte a tema claro/escuro, que o design já contempla.
4. **Autenticação** — Auth.js com e-mail/senha, Google e Apple. Telas de login/cadastro fiéis ao `Primeiro Acesso.dc.html`. **Revisto em 2026-09-04:** a aba "Criar conta" e os botões "Continuar com Google" e "Continuar com Apple" saíram da tela de login, que ficou só com e-mail e senha. O provider Google em `lib/auth/index.ts` e a Server Action `cadastrar` continuam no código — o que mudou é que não há mais porta de entrada por eles na interface.
5. **Onboarding** — fluxo de 9 passos conforme o design: nome → moeda → país → objetivo → recebe salário → valor → dia de pagamento → conexão bancária → conclusão. Quem responde "não, é variável" em "recebe salário" pula os passos de valor e dia de pagamento, indo direto para conexão bancária — comportamento que o design já implementa. A etapa de conexão bancária aparece, mas apenas com a opção "fazer depois" ativa, já que Open Finance está fora de escopo.
6. **Shell do app** — layout autenticado com sidebar, navegação entre áreas, alternância de tema. Áreas ainda não implementadas exibem o estado "em construção" que o próprio design já define.
7. **`lib/finance/money.ts`** — helper de valores monetários, com testes. É a primeira peça porque todo o resto depende dela.

### Pré-requisito aberto pela revisão de 2026-09-04

Retirar a aba "Criar conta" só é seguro depois que existir um jeito de criar conta fora da interface — e **hoje não existe.** O `prisma/seed.ts` não cria usuário: ele recebe um e-mail por argumento, faz `findUnique` e aborta com "Cadastre-se e complete o onboarding no app antes de rodar o seed". Ele semeia contas, cartões, categorias e transações *para* um usuário que a tela de cadastro já criou.

Então a remoção depende de um script novo que crie `User` com `passwordHash` (mesmo `bcrypt.hash(senha, 12)` de `app/(auth)/actions.ts`) e, opcionalmente, o `UserProfile` — sem ele, tirar a aba tranca o app para todo mundo, inclusive para os nove specs de E2E, que hoje criam a conta clicando nessa aba. O script vem antes da remoção, não depois.

### Fora de escopo do sub-projeto 0

CRUD de transações, contas e cartões; importação; gráficos e agregações; metas; qualquer funcionalidade do Norte.

### Critério de conclusão

Um usuário consegue criar conta, completar o onboarding, chegar ao shell autenticado com tema claro/escuro funcionando, e navegar entre as áreas. Os dados do onboarding estão persistidos em `UserProfile`. `lib/finance/money.ts` tem testes passando.

**Revisto em 2026-09-04:** o critério foi cumprido em 2026-07 pela tela de cadastro que a decisão de 2026-09-04 retirou. Passa a ler-se: a conta é criada por seed ou script, e o usuário entra com e-mail e senha, completa o onboarding e chega ao shell.

---

## 10. Fonte de verdade do design

O projeto no Claude Design permanece a referência visual. Ao implementar cada tela, o conteúdo do arquivo `.dc.html` correspondente deve ser lido e seguido — cores, espaçamentos, textos e fluxo de estados. Os arquivos usam uma sintaxe própria (`sc-if`, `sc-for`, `{{ }}`) que descreve estado e condicionais; a tradução para React é direta.

Arquivos relevantes:

| Arquivo | Cobre |
|---|---|
| `Primeiro Acesso.dc.html` | Login, cadastro, boas-vindas, onboarding (8 passos). O cadastro e os botões de Google e Apple que o arquivo mostra saíram da interface em 2026-09-04: nesse ponto o design deixou de ser a fonte de verdade |
| `Design System.dc.html` | Tokens, primitivos, componentes |
| `Dashboard v2.dc.html` | Shell, navegação, dashboard, todas as áreas internas |
| `Dashboard.dc.html` | Versão anterior — consultar apenas se houver dúvida sobre evolução |
