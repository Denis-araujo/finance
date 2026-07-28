# Dashboard e relatórios (Sub-projeto 3) — Design

> Spec do terceiro sub-projeto do Echo. Depende dos Sub-projetos 1 (Núcleo financeiro) e 2 (Importação), ambos concluídos e integrados ao `master`.

## 1. Objetivo

Transformar as duas telas que hoje renderizam `<EmConstrucao />` — `/dashboard` e `/relatorios` — nas telas desenhadas em `Dashboard v2.dc.html`: agregações do mês corrente, comparativos com o mês anterior, séries temporais e exportação dos dados do período.

Este sub-projeto não cria nenhum conceito novo de domínio. Ele lê o que os Sub-projetos 1 e 2 já gravam (`Account`, `Transaction`, `Category`) e apresenta. **Nenhuma mudança de schema Prisma.**

## 2. Escopo

### Entra

| `/dashboard` | `/relatorios` |
|---|---|
| Patrimônio total (+ Investido / Reserva) | Resumo do período (4 KPIs) |
| Saldo disponível (por instituição) | Total de despesas — 3/6/12 meses |
| Distribuição por categoria (+ variação vs mês anterior) | Gastos dia a dia (+ comparar com mês anterior) |
| Fluxo de caixa (barras semanais) | Gastos por categoria |
| Últimas transações (5) | Evolução por categoria (tabela) |
| | Receita x Despesa (barras semanais) |
| | Maiores gastos (top 5) |
| | Exportar CSV |

### Renderizado desabilitado, com "em breve"

Mesmo padrão já usado no projeto: a aba "Regras automáticas" ficou desabilitada durante o Sub-projeto 1 e foi habilitada no 2; o botão "+ Conectar conta" segue desabilitado desde a Fundação. O layout do `Dashboard v2` fica fiel desde já, e o sub-projeto dono preenche o bloco depois.

- **Card "Orçamento do mês"** (Dashboard) — precisa do modelo `Budget` → Sub-projeto 5
- **Hero de resumo e painel Echo** (Dashboard) — → Sub-projeto 6
- **Botão "Exportar PDF"** (Relatórios) — exige lib de geração e um layout de documento próprio; fica para uma iteração seguinte deste mesmo sub-projeto

### Fora de escopo (decidido com o usuário nesta sessão)

- **Dívida de cartão no patrimônio.** Fatura é conceito do Sub-projeto 4. O campo `total` de `computeNetWorth` soma apenas saldos de conta; quando o Sub-projeto 4 chegar, subtrair a fatura em aberto é uma mudança localizada nessa função.
- **Sino de notificações do cabeçalho** ("N conta(s) vencem nos próximos 5 dias"). É o "Próximas contas" que o Sub-projeto 1 já adiou por não ter modelo no schema.
- **Exportação em PDF e em Excel binário (`.xlsx`).** A exportação desta v1 é CSV, que o próprio parser da Importação já lê — importar e exportar fecham o ciclo no mesmo formato.
- **`Dashboard v3.dc.html`.** Existe no projeto do Claude Design e redesenha a tela de Dashboard (hero de "livre para gastar", ritmo de gasto, projeção), mas o usuário confirmou nesta sessão que **o v2 continua sendo a fonte de verdade**. O v3 depende ainda mais de `Budget` e do Echo.
- **Seletor de mês.** O design não tem um; o Dashboard e os blocos mensais do Relatórios são sempre o mês corrente. Ver decisão 3.

## 3. Arquitetura

Segue a regra da Fundação, igual aos sub-projetos anteriores: `lib/finance/` é puro (não importa React nem Prisma), `lib/db/` é o único lugar que fala com o banco, e componentes nunca chamam Prisma direto.

### Convenção de idioma

**Português é para o que o usuário lê. Código é em inglês.**

| Em português | Em inglês |
|---|---|
| Texto de interface, rótulos, mensagens de erro | Funções, tipos, variáveis, parâmetros |
| Rotas (`/relatorios`, `/transacoes`) — a URL é visível | Nomes de arquivo e de componente |
| Cabeçalho do CSV exportado (o usuário abre na planilha) | Comentários? Não: seguem em português, como no resto do projeto |

O código existente não segue isso: os campos do schema Prisma são quase todos em português (`valor`, `descricao`, `saldoAtual`, `instituicao`) e aparecem em mais de 30 arquivos, e a maioria dos tipos exportados também (`Totais`, `TransacaoFiltravel`, `LinhaImportada`). Renomear tudo isso é um refactor à parte, com migração de schema — **fora do escopo deste sub-projeto**.

O que permite aplicar a convenção mesmo assim é um padrão que já existe: `lib/finance/` declara seus próprios tipos de entrada em vez de importar do Prisma (é o que `TransacaoFiltravel` faz). Estendendo isso, os tipos novos são declarados em inglês e a tradução do português do schema acontece num único ponto — `lib/db/reports.ts`. Todo o código novo fica em inglês sem tocar no schema, e um eventual `@map` futuro nos campos do Prisma não exigiria mexer em `lib/finance/`.

```
page.tsx (Server Component)
   │  auth → userId
   ├─ lib/db/reports.ts ──── uma consulta: transações CONFIRMADAS numa janela
   │                          + contas não arquivadas (saldos)
   ├─ lib/finance/*.ts ────── puro: séries, totais, comparativos, rankings
   └─ props → componentes
                 ├─ lib/finance/charts.ts ── puro: séries → coordenadas
                 └─ components/charts/*.tsx ── SVG que só desenha
```

### Por que agregação em funções puras, e não em SQL

`lib/finance/transactions.ts` já abriga `computeTotals`, `computeCategoryExpenseShares` e `groupByDate` — puras, testáveis sem banco. As agregações novas seguem o mesmo caminho: `lib/db/` faz **uma** consulta de janela e entrega; o resto é aritmética.

Agregar com `groupBy` do Prisma escalaria melhor, mas isto é finanças pessoais — centenas a poucos milhares de linhas por ano. O custo real seria de teste: cada agregação em SQL vira teste de integração contra Postgres, e a suíte atual roda 225 testes em segundos justamente porque a lógica está em funções puras. Pré-agregação em tabela materializada foi descartada como solução para um problema de escala que este app não tem.

### Por que SVG à mão, e não uma biblioteca de gráficos

O `Dashboard v2` já descreve os gráficos como SVG com coordenadas calculadas (`area.points`, `area.areaPath`, `bar.bars`, `reportTrend.gridMid`). Isso é, na prática, a especificação de um conjunto de funções de geometria — que viram teste unitário puro, sem DOM.

Recharts traria eixos e tooltip prontos, ao custo de ~100 KB no bundle, um DOM próprio que briga com os tokens de cor do projeto, e ainda assim trabalho para reproduzir os detalhes do mockup: marcador tracejado do mês anterior, guia vertical no hover e tooltip com layout próprio. Alto demais para evitar ~80 linhas de matemática que a gente controla.

### Onde o estado vive

**`/dashboard` é inteiro Server Component.** Não há interação que mude dados; como a geometria é calculada no servidor, o SVG renderiza lá também. O único Client Component no caminho é o `CabecalhoPagina`, que já existe. Nenhum JavaScript novo é enviado ao browser.

**`/relatorios` tem estado de interface** (chips de período, toggle de comparação, hover do tooltip), então `ReportsView.tsx` é Client Component. O servidor computa a janela de 12 meses **uma vez** e o cliente fatia para 3, 6 ou 12; o toggle apenas liga a visibilidade de uma série que já veio pronta. Nenhum round-trip ao mexer nos controles, e nenhuma Server Action nova neste sub-projeto.

A exportação é um **Route Handler**, `app/api/relatorios/export/route.ts`, devolvendo `text/csv` com `Content-Disposition: attachment` — espelhando `app/api/importacoes/upload/route.ts`, que já existe. Entra por Route Handler, sai por Route Handler.

## 4. Decisões

### Decisão 1 — Só transações `CONFIRMADA` entram nas agregações

O Sub-projeto 2 fez `listTransactions` filtrar `PENDENTE_REVISAO`. As agregações seguem a mesma regra: um lote importado e ainda não revisado não pode mexer nos gráficos antes de o usuário aprovar. `PENDENTE_REVISAO` já não entra no `saldoAtual` da conta, então incluí-la aqui produziria um Dashboard incoerente com a tela de Contas.

### Decisão 2 — Todas as fronteiras de data usam getters UTC

Datas de transação são gravadas como meia-noite UTC, e `lib/finance/transactions.ts` já usa getters UTC de propósito (`isSameMonth`, `inicioDoDia`) com comentários explicando o porquê. Já "hoje" vem do fuso local, via `lib/utils/hojeLocal.ts`.

Toda fronteira nova de mês, semana e dia usa getters UTC. Misturar os dois desloca o dia em fusos negativos como o do Brasil e quebraria exatamente no primeiro e no último dia do mês — o mesmo bug que o commit `ed6b0ae` já corrigiu uma vez. Por isso as fronteiras ficam concentradas em **um** módulo (`lib/finance/period.ts`) em vez de espalhadas por seis.

### Decisão 3 — Os chips de período controlam apenas o gráfico de tendência

No `Dashboard v2`, os chips aparecem dentro da seção "Comparação temporal", mas outros blocos falam em "período" ("Resumo do período", "Vs. período anterior", "Exporte os dados deste período") e vários são explicitamente fixos no mês ("Gastos dia a dia — julho", colunas "Mês passado / Este mês").

Leitura adotada, confirmada com o usuário: **os chips (3/6/12 meses) controlam só o gráfico "Total de despesas"**. Todo o resto da tela é o mês corrente, e "vs. período anterior" significa o mês anterior. É a leitura literal do mockup e evita inventar regra para o que aconteceria com os blocos diário e semanal quando o período passasse de um mês.

A exportação segue o mesmo recorte: exporta as transações do **mês corrente**.

### Decisão 4 — "Gastos dia a dia" é acumulado, não gasto bruto por dia

O toggle "comparar com mês anterior" existe para responder *"estou gastando mais rápido que mês passado?"*. Duas séries de valor bruto viram ruído visual — picos em dias aleatórios que não sustentam comparação. Acumulado responde à pergunta diretamente: linha cheia acima da tracejada significa estar à frente do ritmo do mês anterior. O gráfico de área com preenchimento do mockup é a forma típica de série acumulada.

O título permanece "Gastos dia a dia — <mês>", como no design; o eixo é o dia do mês, e o valor em cada ponto é o acumulado até aquele dia.

Quando o mês anterior tem mais dias que o corrente, a série de comparação é truncada no mesmo número de dias — comparar 31 dias contra 28 exageraria a diferença no fim do gráfico.

### Decisão 5 — Barra e marcador da Distribuição por categoria usam escala comum

Cada linha mostra a barra do mês atual e um marcador da posição do mês anterior. Os dois são escalados pelo **maior valor entre as duas listas** (atual e anterior, todas as categorias). Escalar cada um pelo total do seu próprio mês tornaria o marcador incomparável com a barra, já que os totais dos dois meses diferem.

### Decisão 6 — A tag "atenção" usa um limiar explícito de 30%

O design tem `cat.attention` mas não define quando liga. Regra adotada: a categoria ganha a tag quando a despesa do mês é **≥ 30% maior** que a do mês anterior, **e** o mês anterior não foi zero.

A segunda condição importa: sem ela, toda categoria usada pela primeira vez nasceria em "atenção", o que treinaria o usuário a ignorar o aviso. O limiar é um número escolhido, não derivado — fica numa constante única, fácil de ajustar.

### Decisão 7 — Mapeamento de patrimônio a partir de `TipoConta`

`TipoConta` já tem os quatro valores necessários:

| Métrica do design | Composição |
|---|---|
| Patrimônio total | todas as contas não arquivadas |
| Investido | contas `INVESTIMENTO` |
| Reserva | contas `POUPANCA` |
| Saldo disponível | contas `CORRENTE` + `CARTEIRA` |

O detalhamento por instituição ("Nubank R$ X · Itaú R$ Y") agrupa por `Account.instituicao`. O campo é opcional no schema, então contas sem instituição são agrupadas pelo próprio `nome` — evita um balde "null" sem rótulo na interface.

## 5. Estrutura de arquivos

```
lib/finance/
  period.ts             startOfMonth, endOfMonth, previousMonth, lastNMonths,
                        daysInMonth, monthLabel — todas em UTC
  netWorth.ts           computeNetWorth(accounts)
  series.ts             computeMonthlySeries, computeWeeklySeries, computeDailySeries
  categoryStats.ts      compareCategories, computeCategoryEvolution
  topExpenses.ts        topExpenses(transactions, n)
  charts.ts             linearScale, linePoints, areaPath, barLayout
  csv.ts                serializeTransactionsCsv

lib/db/
  reports.ts            findTransactionsInRange, findAccountBalances
                        (traduz Prisma → tipos de domínio em inglês)

app/(app)/dashboard/
  page.tsx                   Server: auth → carrega → agrega → compõe
  SummaryCard.tsx            usado 2x: Patrimônio total e Saldo disponível
  BudgetCard.tsx             desabilitado, "em breve"
  CategoryBreakdown.tsx
  CashFlow.tsx
  RecentTransactions.tsx
  EchoPanel.tsx              desabilitado, "em breve"

app/(app)/relatorios/
  page.tsx                   Server: janela de 12 meses, agrega uma vez
  ReportsView.tsx            Client: chips, toggle, hover
  PeriodSummary.tsx
  ExpenseTrend.tsx
  DailySpending.tsx
  CategorySpending.tsx
  CategoryEvolution.tsx
  IncomeVsExpense.tsx
  TopExpenses.tsx
  ExportCard.tsx

components/charts/
  AreaChart.tsx              serve "6 meses" e "dia a dia"
  BarChart.tsx               serve "Fluxo de caixa" e "Receita x Despesa"

app/api/relatorios/export/
  route.ts
```

`SummaryCard` é usado duas vezes e cada componente de gráfico serve duas telas — é o que impede este conjunto de virar dezoito arquivos quase idênticos.

As **rotas seguem em português** (`/dashboard`, `/relatorios`) porque a URL é visível ao usuário e acompanha as que já existem (`/transacoes`, `/contas`, `/cartoes`, `/importacoes`). O mesmo vale para todo texto de interface. Identificadores de código — funções, tipos, variáveis, nomes de arquivo — ficam em inglês.

## 6. Contratos das funções puras

Como `lib/finance/` não importa Prisma, cada módulo declara o subconjunto mínimo que consome — o mesmo padrão de `TransacaoFiltravel` em `lib/finance/transactions.ts`. Aqui esse padrão faz um trabalho extra: como os campos do schema estão em português (`valor`, `saldoAtual`, `instituicao`), declarar tipos próprios permite que **todo o código novo seja inglês**, com a tradução acontecendo num único lugar — `lib/db/reports.ts`.

```ts
// tipos de domínio, declarados no próprio lib/finance/
export type AccountType = 'CORRENTE' | 'POUPANCA' | 'INVESTIMENTO' | 'CARTEIRA'
export type TransactionKind = 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA'

export interface AccountBalance {
  name: string
  institution: string | null
  type: AccountType
  balance: number
}

export interface AggregableTransaction {
  date: Date
  amount: number
  kind: TransactionKind
  categoryId: string | null
}

export interface Point {
  x: number
  y: number
}
```

Os literais dos enums (`CORRENTE`, `DESPESA`) permanecem como estão: são valores do enum Prisma, não identificadores nossos, e traduzi-los exigiria migração de banco.

A tradução vive só em `lib/db/reports.ts`:

```ts
function toAccountBalance(conta: Account): AccountBalance {
  return {
    name: conta.nome,
    institution: conta.instituicao,
    type: conta.tipo,
    balance: conta.saldoAtual,
  }
}
```

```ts
// period.ts
export function startOfMonth(date: Date): Date         // meia-noite UTC do dia 1
export function endOfMonth(date: Date): Date           // último instante UTC do mês
export function previousMonth(date: Date): Date
export function lastNMonths(reference: Date, n: number): Date[]
export function daysInMonth(date: Date): number
export function monthLabel(date: Date): string         // "jul", pt-BR, timeZone UTC

// netWorth.ts
export interface NetWorth {
  total: number
  invested: number
  savings: number
  available: number
  byInstitution: { label: string; amount: number }[]
}
export function computeNetWorth(accounts: AccountBalance[]): NetWorth

// series.ts
export interface MonthlyPoint { month: Date; expenses: number }
export interface WeeklyPoint { label: string; income: number; expenses: number; net: number }
export interface DailyPoint { day: number; cumulative: number }

export function computeMonthlySeries(
  transactions: AggregableTransaction[], months: Date[],
): MonthlyPoint[]
export function computeWeeklySeries(
  transactions: AggregableTransaction[], month: Date,
): WeeklyPoint[]
export function computeDailySeries(
  current: AggregableTransaction[], previous: AggregableTransaction[], days: number,
): { current: DailyPoint[]; previous: DailyPoint[] }

// categoryStats.ts
export interface CategoryComparison {
  categoryId: string
  amount: number
  previousAmount: number
  deltaPct: number | null      // null quando o mês anterior foi zero
  barPct: number
  previousMarkerPct: number
  needsAttention: boolean
}
export interface CategoryEvolutionRow {
  categoryId: string
  previous: number
  current: number
  deltaPct: number | null
}

export function compareCategories(
  current: AggregableTransaction[], previous: AggregableTransaction[],
): CategoryComparison[]
export function computeCategoryEvolution(
  current: AggregableTransaction[], previous: AggregableTransaction[],
): CategoryEvolutionRow[]

// topExpenses.ts — genérico: devolve os próprios itens recebidos, para a
// interface manter descrição, conta e categoria sem um segundo lookup
export function topExpenses<T extends { amount: number; kind: TransactionKind }>(
  transactions: T[], n: number,
): T[]

// charts.ts
export interface BarLayout {
  x: number; y: number; width: number; height: number
}

export function linearScale(domain: [number, number], range: [number, number]): (v: number) => number
export function linePoints(values: number[], width: number, height: number): Point[]
export function areaPath(points: Point[], baseY: number): string
export function barLayout(
  series: { income: number; expenses: number }[], width: number, height: number,
): { income: BarLayout; expenses: BarLayout }[]

// csv.ts — o cabeçalho do CSV é texto que o usuário lê numa planilha, então
// sai em português, no formato que o parser da Importação já entende
export function serializeTransactionsCsv(transactions: ExportableTransaction[]): string
```

Todas são **totais**: nunca lançam. Entrada vazia devolve estrutura zerada (`[]`, `0`), e percentual sobre total zero devolve `0` — o mesmo cuidado que `computeCategoryExpenseShares` já tem.

`deltaPct` é `number | null` de propósito: variação percentual contra zero é indefinida, e devolver `0` ou `Infinity` mentiria. `null` obriga a interface a decidir o que mostrar (o design mostra "—").

## 7. Estados vazios

Usuário recém-saído do onboarding chega ao Dashboard **sem nenhuma transação** — aqui o vazio é o caso comum, não a exceção. Cada bloco tem seu estado:

| Bloco | Vazio |
|---|---|
| Patrimônio / Saldo | Valores zerados e convite para cadastrar uma conta |
| Distribuição por categoria | "Nenhuma despesa neste mês" |
| Fluxo de caixa, Receita x Despesa | "Sem dados neste período" — sem eixo quebrado |
| Gastos dia a dia, Tendência | "Sem dados neste período" |
| Últimas transações, Maiores gastos | Lista vazia com convite para lançar |
| Exportação | Botão ativo; CSV sai só com o cabeçalho |

Duas armadilhas numéricas viram teste explícito em `charts.ts`:

- **Série com um único ponto** não pode gerar `NaN` no path nem escala com domínio de largura zero
- **Série toda em zero** (domínio `[0, 0]`) precisa de imagem estável, não divisão por zero

## 8. Tratamento de erro

As funções puras não lançam, então não há erro a tratar no caminho de agregação. Restam dois pontos reais:

- **`page.tsx`** — sem sessão, o middleware já redireciona para `/login`, como nas telas existentes. Perfil ausente é impossível após o onboarding e segue o padrão `perfil!` já usado em `transacoes/page.tsx`.
- **Route Handler de exportação** — sem sessão responde `401`; sem transações no mês responde `200` com um CSV contendo apenas o cabeçalho, e não `204`, para o navegador ainda baixar um arquivo válido e o usuário entender que não há dados em vez de achar que o botão quebrou.

## 9. Testes

| Camada | Ferramenta | Cobre |
|---|---|---|
| Unitário puro | Vitest, sem banco | `period`, `netWorth`, `series`, `categoryStats`, `topExpenses`, `charts`, `csv` |
| Componente | Testing Library | Estados vazios; blocos desabilitados renderizam desabilitados; chip troca a fatia; toggle liga a série de comparação |
| Integração | Vitest + Postgres | Só `lib/db/reports.ts`: janela respeita `userId`, respeita o intervalo, traz só `CONFIRMADA` |
| E2E | Playwright | Dashboard renderiza com dados semeados; trocar chip muda o gráfico; download do CSV |

O grosso da lógica está nas funções puras, então o grosso dos testes é rápido e roda sem `docker compose up`.

Casos que merecem teste nomeado, por serem onde a lógica erra:

- Transação `PENDENTE_REVISAO` não entra em nenhuma agregação (decisão 1)
- Transação no dia 1 e no último dia do mês caem no mês certo (decisão 2)
- Mês anterior com mais dias que o corrente trunca a série de comparação (decisão 4)
- Categoria nova (mês anterior zero) não ganha tag "atenção" (decisão 6) e devolve `deltaPct` nulo (seção 6)
- Conta sem `instituicao` é agrupada pelo nome, não em um balde nulo (decisão 7)

## 10. Fonte de verdade do design

`Dashboard v2.dc.html`, no projeto [Copiloto financeiro com IA](https://claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782) do Claude Design:

| Tela | Linhas |
|---|---|
| Dashboard | 342–525 |
| Relatórios | 1276–1518 |

Cores, espaçamentos e textos saem de lá. `Dashboard v3.dc.html` existe e redesenha o Dashboard, mas **não** é a referência deste sub-projeto — ver seção 2.
