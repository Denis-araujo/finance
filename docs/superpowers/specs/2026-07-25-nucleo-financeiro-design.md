# Núcleo financeiro (Sub-projeto 1) — Design

> Este documento cobre só o Sub-projeto 1 da decomposição definida em `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md` (seção 2). Stack, arquitetura em camadas e modelo de dados já foram decididos lá e não mudam aqui — este spec trata do que constrói em cima disso.

## 1. Contexto

A Fundação entrega auth, onboarding e um shell navegável com todas as áreas como placeholder "em construção". Este sub-projeto tira **Contas** e **Transações** desse estado, usando como fonte de verdade o design em `claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782`, arquivo `Dashboard v2.dc.html` (projeto "Copiloto financeiro com IA").

O schema Prisma da Fundação já modela `Account`, `Category`, `Transaction` e `CategoryRule` — foram criados antecipadamente (ver Fundação, Task 3) exatamente para evitar migration em cascata agora. **Nenhuma mudança de schema é necessária neste sub-projeto.**

### Por que o escopo é mais estreito que "Contas, categorias, transações" à primeira vista

O arquivo de design é uma SPA única com todas as telas do produto (`sc-if value="{{ isContas }}"`, `isTransacoes`, `isCartoes`, `isMetas`, etc. no mesmo arquivo). Layouts prontos frequentemente incluem elementos de outros sub-projetos do roadmap (gráficos de agregação, conexão bancária, contas a pagar). Decisão, junto com o usuário: construir agora só o que este sub-projeto pode entregar sem duplicar trabalho que outro sub-projeto já é dono, ou sem inventar modelo de dados que ainda não existe.

## 2. Escopo

### Entra

| Item | Fonte no design | Observação |
|---|---|---|
| Tela Contas — resumo + lista | linhas 649-850 de `Dashboard v2.dc.html` | Só leitura. Cards "Saldo consolidado", "Entradas do mês", "Saídas do mês", "Contas conectadas" (renomear conceitualmente — sem Open Finance, é só contagem) e lista "Suas contas" |
| Tela Transações — busca, filtros, lista | linhas 259-474 | Busca por descrição, chips de categoria/conta/tipo, sub-chips de cartão, lista agrupada por data |
| Recategorização inline | `tx.openCategorize` / `tx.categoryOptions`, dentro da lista de transações | Clique na categoria de uma transação abre dropdown para trocar |
| Modal "Nova transação" | linhas ~104-179 (bloco `isModalNewtx` dentro do overlay `hasActiveModal`) | Cria transação de receita/despesa vinculada a conta ou cartão |
| Listagem de Categorias | usada nos chips de filtro e no modal | Só leitura — vem de `Category` |
| Seed de dados de teste | novo | Sem UI de criar conta/categoria ainda, o app fica vazio sem isso |

### Fora de escopo (decidido com o usuário, ver histórico de perguntas desta sessão)

- **Conectar conta via Open Finance** — botão "+ Conectar conta" renderiza desabilitado com tooltip "em breve" (mesmo padrão do login Apple na Fundação). Seção "Conexões" do design fica oculta.
- **"Próximas contas"** (contas a pagar, vencimento, badge de dias) — conceito sem modelo no schema hoje. Fica para quando houver spec própria (Metas e planejamento ou sub-projeto dedicado).
- **Regras automáticas de categorização** (`CategoryRule`, painel "Categorias e regras") — entram no Sub-projeto 2 (Importação), onde o caso de uso real é categorizar em massa ao importar extrato.
- **Gráficos "Evolução do saldo" e "Distribuição do patrimônio"** — são agregação/relatório; o Sub-projeto 3 (Dashboard e relatórios) já é dono dessa infraestrutura. Construir aqui duplicaria o trabalho.
- **Criar/editar/arquivar conta, criar/editar categoria** — sem design ainda (usuário vai desenhar depois no claude.ai/design). V1 usa dados de seed.
- **Editar ou excluir uma transação existente** — não desenhado no mockup (só recategorização inline existe). Fica para quando houver design.

### Consequência aceita

Sem UI de criar conta/categoria, um usuário real que termina o onboarding hoje chega a um app vazio — únicas transações possíveis são as que ele lançar contra contas/categorias que **nós** semeamos via script, não que ele criou. Isso é aceitável para este incremento porque o objetivo é validar o núcleo (listar, filtrar, buscar, lançar) enquanto o design de cadastro de conta/categoria não chega.

## 3. Arquitetura da tela

Segue a regra da Fundação: Server Components leem via `lib/db/`, Server Actions escrevem validando com zod e delegam a `lib/finance/` quando há regra de negócio.

```
lib/
  db/
    accounts.ts         listAccounts(userId)
    categories.ts       listCategories(userId)
    transactions.ts     listTransactions(userId), createTransaction(input), recategorize(id, categoryId)
  finance/
    transactions.ts     Puro: groupByDate(), computeTotals() — testável sem banco

app/(app)/
  contas/
    page.tsx             Server Component — só leitura, sem interatividade além do que já existe no shell
  transacoes/
    page.tsx             Server Component — busca dados, delega renderização a TransacoesView
    actions.ts           Server Actions: criarTransacao, recategorizarTransacao
    TransacoesView.tsx   Client Component — estado de busca/filtros (client-side, sobre o array já carregado) + modal
    NovaTransacaoModal.tsx  Client Component
```

**Decisão: filtro e busca são client-side sobre a lista já carregada**, não via query param + novo round-trip ao servidor. Justificativa: o volume de transações de um usuário pessoal não justifica paginação/filtragem no banco ainda, e a UX do mockup (chip reage instantaneamente, busca por tecla) combina com filtragem em memória. Quando o volume crescer (ex: depois da Importação), isso pode virar filtro no servidor sem mudar a interface pública de `listTransactions`.

**Mutações continuam sendo Server Actions** chamadas a partir do Client Component (criar transação, recategorizar), seguindo `revalidatePath` para refletir a mudança — mesmo padrão usado no onboarding da Fundação.

### Correção deliberada em relação ao mockup

O campo "Data" do modal usa placeholder `DD/MM` (sem ano) — ambíguo para lançar transações de anos diferentes. Vamos usar `DD/MM/AAAA` com o ano corrente pré-preenchido, mantendo o mesmo estilo visual. É o tipo de ajuste que o design não define porque é estático; a regra de negócio (data precisa ser inequívoca) é nossa.

## 4. Modelo de dados

Nenhuma mudança. Reaproveita `Account`, `Category`, `Transaction` como definidos em `prisma/schema.prisma` (Fundação, Task 3). Pontos relevantes já modelados que a UI precisa respeitar:

- `Transaction.accountId` XOR `Transaction.creditCardId` — reflete o sub-filtro de cartão do modal (se a conta escolhida tem cartões, mostra chips extras; selecionar um cartão troca o destino da transação).
- `Category.tipo` — os chips de categoria no modal mostram categorias compatíveis com o tipo escolhido, tanto Receita quanto Despesa (a checagem de compatibilidade é reforçada no `lib/db/`, não só na UI — ver seção 6).
- `Transaction.valor` sempre positivo, sinal vem de `tipo` — `parseMoney`/`formatMoney` de `lib/finance/money.ts` (já existe) fazem a conversão do campo "Valor". A moeda usada no parse é a da conta/cartão de destino escolhido (não a `moedaBase` do usuário) — evita interpretar o valor na moeda errada quando a conta selecionada não é a moeda padrão do perfil.
- `Transaction.status` — toda transação criada manualmente nasce `CONFIRMADA` (a regra de `PENDENTE_REVISAO` é só para importação, fora de escopo aqui).
- `Account.saldoAtual` é mantido como o saldo corrente de fato: `createTransaction` ajusta esse campo atomicamente (mesma transação de banco do insert) quando a transação pertence a uma conta — soma para receita, subtrai para despesa. Transações de cartão não tocam `saldoAtual` (fatura é conceito de sub-projeto futuro). Sem isso, "Saldo consolidado" em Contas ficaria congelado no valor do seed.

## 5. Seed de dados de teste

Script novo (`prisma/seed.ts`, rodado via `npx prisma db seed` ou script próprio) que cria, para o usuário autenticado de teste:

- 2-3 `Account` (ex: conta corrente, poupança)
- 1 `CreditCard` vinculado a uma das contas (para exercitar o sub-filtro de cartão)
- ~8 `Category` cobrindo os tipos RECEITA e DESPESA (ex: Salário, Freelance / Alimentação, Transporte, Moradia, Lazer, Saúde, Assinaturas, Outros)
- Algumas `Transaction` de exemplo, para a lista não nascer vazia

Não roda em produção automaticamente — é uma ferramenta de desenvolvimento/teste, igual ao `docker-compose.yml` da Fundação.

## 6. Estratégia de testes

- `lib/finance/transactions.test.ts` — `groupByDate` e `computeTotals` são puros, testados sem banco (mesmo padrão de `money.test.ts`).
- `lib/db/transactions.test.ts` (integração, banco real) — `createTransaction` respeita a constraint conta-XOR-cartão; `recategorize` só aceita categoria do `tipo` compatível.
- E2E (Playwright) — estender `e2e/` com um fluxo: logar → ir em Transações → abrir "Nova transação" → preencher → confirmar → ver o item na lista agrupado no dia certo → filtrar por categoria e conferir que reduz a lista → buscar por descrição.

## 7. Critério de conclusão do Sub-projeto 1

- [ ] Tela Contas mostra resumo (saldo consolidado, entradas/saídas do mês) e lista de contas do usuário
- [ ] Botão "Conectar conta" existe, desabilitado, com tooltip "em breve"
- [ ] Tela Transações: busca por descrição, filtro por categoria/conta/tipo, sub-filtro de cartão quando aplicável
- [ ] Lista de transações agrupada por data, com totais de entradas/saídas/saldo do resultado filtrado
- [ ] Modal "Nova transação" cria transação respeitando conta-XOR-cartão e categoria compatível com o tipo
- [ ] Recategorização inline funciona (clicar na categoria, escolher outra, persistido)
- [ ] Seed popula contas, categorias, cartão e transações de teste
- [ ] `npm run typecheck && npm test && npm run test:e2e` sem falhas

## 8. Fonte de verdade do design

`claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782`, arquivo `Dashboard v2.dc.html`. Nomes de variáveis do mockup (`newTxDesc`, `newTxValue`, `newTxAccountChips` etc.) servem de guia para nomear os equivalentes no código, mas não são vinculantes — o mockup é referência visual/comportamental, o Prisma schema é a fonte de verdade dos nomes de campo.
