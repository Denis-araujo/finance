# Metas e planejamento (Sub-projeto 5) — Design

> Spec do quinto sub-projeto do Echo. Depende do Sub-projeto 1 (Núcleo financeiro) e do 3 (Dashboard e relatórios), ambos concluídos. Stack, arquitetura em camadas e modelo de dados vêm de `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md`.

## 1. Objetivo

Transformar `/metas` — hoje um `<EmConstrucao />` — na tela desenhada em `Dashboard v2.dc.html`: metas com acumulado, progresso, previsão de conclusão e status; evolução do total guardado; e as próximas conquistas. Junto, ativar o `Budget`, que fecha a última pendência aberta do Dashboard: o card "Orçamento do mês", renderizado desabilitado desde o Sub-projeto 3.

É o primeiro sub-projeto que **muda o schema**. `Goal` e `Budget` existem desde a Fundação, mas nada no schema diz como o acumulado de uma meta cresce — e sem esse histórico não há ritmo, não há previsão e não há gráfico de evolução. A decisão 1 trata disso.

## 2. Escopo

### Entra

| Bloco | Origem do dado |
|---|---|
| Resumo geral: total economizado, metas ativas, próxima conquista, progresso médio | derivado |
| Suas metas: acumulado, objetivo, barra, "X% concluído · faltam Y", previsão, prazo, badge de status | `Goal` |
| Evolução das metas: total acumulado nos últimos 6 meses | `GoalContribution` |
| Próximas conquistas: as duas metas ativas de maior progresso | derivado |
| Limites por categoria: limite, gasto do mês, barra de uso | `Budget` |
| Modal "+ Nova meta" | novo |
| Modal "Registrar aporte" | novo |
| Ação "Marcar como concluída" | novo |
| Modal de limite mensal por categoria | novo |
| Card "Orçamento do mês" do Dashboard, ligado ao `Budget` | `Budget` |

### Renderizado desabilitado, com "em breve"

- **Painel "Recomendações"** da tela de Metas → Sub-projeto 6. Mesmo padrão do `EchoPanel` (Dashboard) e do `EchoInsightsPanel` (Cartões): o layout do design fica fiel desde já e o sub-projeto dono preenche depois.

### Fora de escopo (decidido com o usuário nesta sessão)

- **Editar e excluir meta.** O design não tem essas ações, e a mesma linha foi seguida no Sub-projeto 4 com editar/arquivar cartão. Criar, aportar e concluir cobrem o ciclo de vida útil da meta nesta rodada.
- **Reverter ou excluir um aporte.** Consequência da anterior: o ledger é append-only nesta v1.
- **Meta vinculada a uma conta.** Os dados do mockup sugerem essa leitura (o acumulado da "Reserva de emergência" é igual ao saldo da poupança), mas amarrar `Goal` a `Account` impede duas metas de dividirem uma conta e deixa de fora a meta sem conta própria. Ver decisão 1.
- **Aporte como transação.** Guardar dinheiro numa meta é, no mundo real, uma transferência entre contas. Não existe conceito de transferência no produto hoje, e inventá-lo aqui abriria um sub-projeto dentro deste. Ver decisão 2.
- **Seletor de mês no orçamento.** Como no Sub-projeto 3, os blocos mensais são sempre o mês corrente. Os limites de meses passados continuam gravados e legíveis no banco; simplesmente não há tela para navegá-los.
- **Orçamento por subcategoria.** `Category` tem `parentId`, mas o limite é definido na categoria onde a transação está classificada, sem soma hierárquica. Herança de limite é regra nova, sem respaldo no design.
- **Alerta de estouro de orçamento.** Notificar que um limite estourou é insight — Sub-projeto 6. Aqui o estouro aparece na tela, sem disparar nada.

## 3. Arquitetura

Segue a regra da Fundação: `lib/finance/` é puro (não importa React nem Prisma), `lib/db/` é o único lugar que fala com o banco, componentes nunca chamam Prisma direto.

```
lib/finance/goals.ts       progresso, ritmo, previsão, status, KPIs
lib/finance/goalSeries.ts  série acumulada de 6 meses
lib/finance/budgets.ts     gasto vs. limite, por categoria e total
lib/db/goals.ts            listar, criar, aportar (atômico), concluir
lib/db/budgets.ts          limites vigentes (com fallback), gravar limite
app/(app)/metas/           Server Component + três modais Client
```

`goals.ts` e `goalSeries.ts` são módulos separados porque respondem a perguntas diferentes com entradas diferentes: o primeiro olha uma meta por vez e devolve o estado dela hoje; o segundo olha o ledger inteiro e devolve uma série temporal. Juntá-los faria um módulo carregar dois conjuntos de tipos de entrada sem que nenhuma função usasse os dois.

### Onde o estado vive

A página é Server Component do início ao fim. Os três modais são os únicos Client Components, e o estado que eles guardam é apenas o do próprio formulário — o dado real está no banco, e a atualização da tela vem de `revalidatePath`, não de estado no cliente. Mesmo desenho do `NewCardModal` do Sub-projeto 4.

## 4. Decisões

### Decisão 1 — Aportes são um ledger próprio

Novo modelo:

```prisma
model GoalContribution {
  id       String   @id @default(cuid())
  goalId   String
  valor    Int      // centavos, sempre positivo
  data     DateTime
  criadoEm DateTime @default(now())

  goal Goal @relation(fields: [goalId], references: [id], onDelete: Cascade)

  @@index([goalId])
}
```

`Goal` ganha apenas o lado inverso da relação. `Budget` fica intacto.

As alternativas descartadas:

- **Editar `Goal.valorAtual` direto, sem ledger.** Zero migration, mas sem histórico não existe ritmo mensal — e sem ritmo caem juntos o gráfico de evolução, a previsão de conclusão e o badge de status, que são o conteúdo da tela.
- **`Goal.accountId`, acumulado igual ao saldo da conta.** Também exige migration, e amarra o modelo: duas metas não dividem uma conta, e meta sem conta própria fica de fora.

O ledger é a estrutura que o dado pede: um aporte é um evento com valor e data, e é exatamente o que a tela precisa consultar.

### Decisão 2 — `valorAtual` continua sendo campo mantido, não derivado

O aporte é gravado e `Goal.valorAtual` é incrementado **na mesma transação de banco**. É o padrão que `createTransaction` já usa com `Account.saldoAtual` desde o Sub-projeto 1, e pela mesma razão: somar o ledger inteiro em toda leitura de toda tela não se paga, e o campo mantido é a verdade de hoje sem custo de agregação.

O aporte **não** cria `Transaction`. Um aporte que virasse despesa apareceria como gasto no Dashboard, nos Relatórios e no orçamento — guardar dinheiro passaria a contar como gastar dinheiro. Modelar a transferência de verdade (débito numa conta, crédito na meta) exige um conceito que o produto não tem.

### Decisão 3 — A série de 6 meses é reconstruída para trás

O ponto do mês corrente é o total acumulado de hoje (soma dos `valorAtual`). Cada ponto anterior sai subtraindo os aportes ocorridos depois daquele mês.

As alternativas descartadas:

- **Soma cumulativa a partir do zero.** Precisa de todos os aportes desde sempre para desenhar 6 pontos; a consulta cresce com a idade da conta.
- **Snapshot mensal materializado.** Consulta barata e fixa, mas exige job agendado — que o projeto não tem — e um mês sem snapshot vira buraco no gráfico. É o mesmo modelo materializado que o Sub-projeto 4 recusou para fatura.

A reconstrução usa uma consulta só, limitada à janela de 6 meses, e a série fecha por construção no valor real de hoje.

### Decisão 4 — O ritmo é a média dos 3 meses completos anteriores

O mês corrente fica **fora** da média: no dia 2 ele está quase vazio e puxaria a previsão para longe todo início de mês. Meta criada há menos de 3 meses usa os meses decorridos desde `criadoEm`, com piso de 1 — do contrário uma meta de um mês teria o aporte dividido por 3 e nasceria "atrasada".

Janela de 3 meses, e não de 6: 6 meses reagiria devagar demais a uma mudança de comportamento, que é justamente o que a previsão deveria mostrar.

### Decisão 5 — Previsão sem ritmo não vira data

Ritmo zero com valor faltando não produz previsão: o campo mostra `—` e o badge é **sem ritmo**. Extrapolar uma data a partir de zero daria infinito; escolher um número arbitrário no lugar seria inventar dado.

Tabela completa do badge:

| Situação | Badge |
|---|---|
| `concluida`, ou acumulado ≥ alvo | concluída |
| sem `prazo` (o campo é opcional no schema) | em andamento |
| previsão anterior ao mês do prazo | adiantada |
| previsão no mesmo mês do prazo | no ritmo |
| previsão posterior ao prazo | atrasada |
| ritmo 0 com valor faltando | sem ritmo |

A tabela é uma lista de casos, não uma ordem de avaliação: uma meta pode ser ao mesmo tempo "sem prazo" e "sem ritmo". Nesse encontro **"sem ritmo" vence** — é a informação acionável, e é o que a seção 7 pede para a meta sem nenhum aporte.

A comparação é por **mês**, não por dia: previsão e prazo são apresentados como `nov/2026`, e comparar dias sugeriria uma precisão que uma média de 3 meses não tem.

### Decisão 6 — O limite do mês tem fallback, não job

`Budget` é único por `[userId, categoryId, mesReferencia]`, então em 1º de agosto não existe linha nenhuma para agosto. Em vez de um job que copia as linhas do mês anterior, a **leitura** faz fallback: sem linha para o mês corrente, vale o limite mais recente já definido para aquela categoria.

Definir ou alterar um limite grava sempre no mês corrente. O histórico fica intacto — um mês que teve limite de R$ 800 continua tendo sido R$ 800 — e nada precisa rodar na virada do mês.

### Decisão 7 — O total do orçamento só conta categorias com limite

O card do Dashboard soma os limites vigentes e, do outro lado, soma os gastos **apenas das categorias que têm limite**. Somar o gasto de todas as categorias contra um limite parcial faria o "Disponível" mentir: apareceria estouro em quem gastou dentro de todos os limites que definiu.

Estouro é estado previsto, não erro: o disponível fica negativo, em cor de alerta, e a barra trava em 100%.

### Decisão 8 — A cor da meta é derivada do `id`

O design pinta uma faixa colorida no topo de cada card de meta, mas `Goal` não tem campo de cor — tem `icone`, opcional. Acrescentar `cor` só para isso não se justifica: a cor sai de uma paleta fixa, indexada deterministicamente pelo `id` da meta. Nenhuma meta troca de cor entre um render e outro, e nenhum campo novo entra no schema.

### Decisão 9 — O bloco de limites não está no design

A tela de Metas do `Dashboard v2` não tem orçamento, e o Dashboard só mostra o total consolidado — não existe desenho de onde o limite é definido. O bloco "Limites por categoria" entra em `/metas` porque é a tela que o próprio design chama de "seu centro de planejamento financeiro", e reaproveita o padrão de linha com barra de `CategoryBreakdown` e `CreditCardItem` em vez de inventar vocabulário visual novo.

Pela mesma razão, o botão "+ Nova meta" também não existe no design — a tela de Metas não tem ação nenhuma no cabeçalho, ao contrário de Cartões. Ele segue o padrão do "+ Adicionar cartão" já implementado.

## 5. Estrutura de arquivos

```
prisma/
  schema.prisma                 (modificar) + GoalContribution
  migrations/<timestamp>_goal_contributions/

lib/finance/
  goals.ts              goals.test.ts
  goalSeries.ts         goalSeries.test.ts
  budgets.ts            budgets.test.ts

lib/db/
  goals.ts              goals.test.ts       (integração)
  budgets.ts            budgets.test.ts     (integração)

app/(app)/metas/
  page.tsx                    Server: carrega → agrega → compõe
  GoalsSummary.tsx            4 KPIs do topo
  GoalItem.tsx                card da meta, badge, barra, previsão
  GoalsEvolution.tsx          gráfico de 6 meses (usa AreaChart)
  UpcomingAchievements.tsx    as 2 metas ativas de maior progresso
  CategoryLimits.tsx          limites por categoria
  EchoRecommendations.tsx     desabilitado, "em breve"
  NewGoalModal.tsx            Client Component
  ContributionModal.tsx       Client Component
  BudgetLimitModal.tsx        Client Component
  actions.ts                  4 Server Actions

app/(app)/dashboard/
  BudgetCard.tsx              (modificar) deixa de ser placeholder
  page.tsx                    (modificar) carrega limites e passa props

e2e/
  metas.spec.ts
```

`GoalsSummary` segue o `CardsSummary` do Sub-projeto 4 — quatro indicadores simples — e não o `SummaryCard` do Dashboard, que tem detalhamento por instituição e formato próprio.

`GoalsEvolution` **reaproveita** o `AreaChart` de `components/charts/`: são seis pontos mensais com rótulo formatado, exatamente a assinatura que o componente já expõe (`values`, `formatValue`, `pointLabel`, `axisLabels`).

## 6. Contratos das funções puras

Como `lib/finance/` não importa Prisma, cada módulo declara os tipos que consome — mesmo padrão de `AccountBalance`/`AggregableTransaction` no Sub-projeto 3 e de `CreditCardInput` no 4.

```ts
// tipos de domínio
export interface GoalInput {
  id: string
  name: string
  targetAmount: number
  currentAmount: number
  /** Ausente quando a meta não tem prazo. */
  deadline: Date | null
  completed: boolean
  createdAt: Date
}

export interface ContributionInput {
  goalId: string
  amount: number
  date: Date
}

export type GoalStatus =
  | 'concluida'
  | 'adiantada'
  | 'noRitmo'
  | 'atrasada'
  | 'semRitmo'
  | 'emAndamento'

// goals.ts
export interface GoalProgress {
  goalId: string
  /** 0–100, limitado nas duas pontas. */
  pct: number
  remaining: number
  /** Média mensal dos 3 meses completos anteriores (decisão 4). */
  monthlyPace: number
  /** Primeiro dia do mês previsto; null quando o ritmo é 0 (decisão 5). */
  forecast: Date | null
  status: GoalStatus
}

export interface GoalsOverview {
  totalSaved: number
  activeCount: number
  /** Meta ativa de maior progresso; empate desempata pelo menor faltante. */
  nextAchievement: { goalId: string; pct: number } | null
  /** Média simples dos percentuais das metas ativas, 0–100. */
  averagePct: number
}

export function computeGoalProgress(
  goal: GoalInput, contributions: ContributionInput[], today: Date,
): GoalProgress

export function computeGoalsOverview(
  goals: GoalInput[], progresses: GoalProgress[],
): GoalsOverview

// goalSeries.ts
/**
 * Nome próprio porque `MonthlyPoint` já existe em lib/finance/series.ts com
 * outra forma (`{ month, expenses }`) — dois tipos homônimos e diferentes no
 * mesmo diretório confundiriam na importação.
 */
export interface GoalsMonthlyPoint {
  month: Date
  total: number
}

/** Reconstrói para trás a partir de `currentTotal` (decisão 3). */
export function computeGoalsSeries(
  currentTotal: number, contributions: ContributionInput[], today: Date, months: number,
): GoalsMonthlyPoint[]

// budgets.ts
export interface BudgetLimit {
  categoryId: string
  monthlyAmount: number
}

export interface BudgetUsage {
  categoryId: string
  limit: number
  spent: number
  /** 0–100, travado em 100 no estouro (decisão 7). */
  usagePct: number
  /** Negativo quando estourou. */
  available: number
  exceeded: boolean
}

/**
 * `AggregableTransaction` é o tipo que lib/finance/series.ts já expõe
 * (`{ date, amount, kind, categoryId }`), reaproveitado aqui em vez de
 * duplicado. Ele não carrega `status`: o recorte de `CONFIRMADA` acontece em
 * `findTransactionsInRange`, na camada de banco (ver seção 3 do Sub-projeto 3).
 *
 * Limite zero significa **categoria sem limite**: ela não entra na lista de
 * uso nem nos totais, e portanto nunca aparece como estourada.
 */

export interface BudgetTotals {
  limit: number
  spent: number
  available: number
  usagePct: number
  exceeded: boolean
}

export function computeBudgetUsage(
  limits: BudgetLimit[], transactions: AggregableTransaction[],
): BudgetUsage[]

export function computeBudgetTotals(usages: BudgetUsage[]): BudgetTotals
```

Todas são **totais**: nunca lançam. Entrada vazia devolve estrutura zerada, e percentual sobre alvo ou limite zero devolve `0` — mesmo cuidado de `computeCategoryExpenseShares` e de `computeCardSummary`.

`computeGoalProgress` recebe apenas os aportes **da própria meta**; agrupar por `goalId` é trabalho de quem chama, na página.

`forecast` sai como `Date | null` e é formatado na interface com `monthLabel` de `lib/finance/period.ts` mais o ano (`nov/2026`) — a função pura não devolve string formatada, como já vale para o resto de `lib/finance/`.

Toda fronteira de mês usa `startOfMonth`/`endOfMonth`/`lastNMonths` de `lib/finance/period.ts`, em UTC, e "hoje" chega como parâmetro vindo de `todayLocal()` — nenhuma função pura lê o relógio.

Do gasto do orçamento entram só as transações do tipo `DESPESA`. O recorte de `CONFIRMADA` vem de graça: `/metas` reaproveita `findTransactionsInRange`, que já filtra por status no banco desde o Sub-projeto 3.

## 7. Estados vazios

Usuário sem meta nenhuma é o caso mais comum — hoje não existe nenhuma maneira de criar uma.

| Bloco | Vazio |
|---|---|
| Resumo geral | Indicadores zerados; "Próxima conquista" mostra "—" |
| Suas metas | Convite para criar a primeira meta |
| Evolução das metas | Estado vazio do próprio `AreaChart`, que já trata série toda em zero |
| Próximas conquistas | Oculto quando não há meta ativa |
| Limites por categoria | Convite para definir o primeiro limite |
| Card do Dashboard | Convite para definir um limite, com link para `/metas` — deixa de dizer "em breve" |
| Meta sem nenhum aporte | Barra vazia, ritmo 0, badge "sem ritmo" — não é erro |

## 8. Tratamento de erro

As funções puras não lançam. Restam as Server Actions, todas validadas com Zod e devolvendo `{ erro }` que o modal exibe sem fechar e sem permitir envio duplicado — comportamento que o `NewCardModal` já acertou no Sub-projeto 4.

| Entrada | Regra |
|---|---|
| Nome da meta | obrigatório, não vazio |
| Valor-alvo | inteiro em centavos, > 0 |
| Prazo | opcional; quando presente, aceita qualquer mês (meta em atraso é estado legítimo) |
| Valor do aporte | inteiro em centavos, > 0 |
| Data do aporte | não pode ser futura; padrão é hoje |
| Limite mensal | inteiro em centavos, ≥ 0; zero equivale a remover o limite, preservando o histórico dos meses anteriores (seção 6) |
| Meta ou categoria de outro usuário | erro genérico, sem revelar existência |

A checagem de posse mora em `lib/db/`, junto da query — nunca no componente, nunca só na action.

## 9. Testes

| Camada | Ferramenta | Cobre |
|---|---|---|
| Unitário puro | Vitest, sem banco | `goals`, `goalSeries`, `budgets` |
| Componente | Testing Library | Badges de status, estados vazios, painel de recomendações desabilitado, validação dos três modais |
| Integração | Vitest + Postgres | `lib/db/goals.ts` e `budgets.ts`: atomicidade do aporte, posse por `userId`, fallback do limite |
| E2E | Playwright | Criar meta → registrar aporte → ver progresso e previsão; definir limite → ver o card do Dashboard sair do estado vazio |

Casos que merecem teste nomeado, por serem onde a lógica erra:

- Meta com alvo zero não divide por zero no percentual (seção 6)
- Meta sem aportes tem ritmo 0 e previsão `null`, não uma data no infinito (decisão 5)
- O mês corrente não entra na média do ritmo (decisão 4)
- Meta criada há 1 mês divide por 1, não por 3 (decisão 4)
- Mês sem aporte no meio da janela mantém o ponto anterior na série, em vez de zerar (decisão 3)
- Série de 6 meses atravessando a virada do ano usa os meses certos (decisão 3)
- Aporte gravado e `valorAtual` incrementado na mesma transação: falha em um desfaz o outro (decisão 2)
- Aporte não cria `Transaction` nem aparece nos Relatórios (decisão 2)
- Sem linha de `Budget` no mês corrente, o limite do mês anterior é usado na leitura, sem gravar linha nova (decisão 6)
- Gravar limite duas vezes no mesmo mês atualiza a linha existente, respeitando o `@@unique` (decisão 6)
- Categoria com limite zero não aparece como estourada nem entra nos totais (seção 6)
- Categoria sem limite não entra no total do card do Dashboard, nem no limite nem no gasto (decisão 7)
- Gasto acima do limite trava a barra em 100% e deixa o disponível negativo (decisão 7)
- Previsão e prazo no mesmo mês dão "no ritmo", não "atrasada" (decisão 5)

## 10. Fonte de verdade do design

`Dashboard v2.dc.html`, no projeto [Copiloto financeiro com IA](https://claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782) do Claude Design:

| Tela | Linhas |
|---|---|
| Metas | 1104–1274 |
| Card "Orçamento do mês" (Dashboard) | 387–408 |

Cores, espaçamentos e textos saem de lá. O bloco "Limites por categoria", o botão "+ Nova meta" e os três modais não têm desenho (ver decisão 9) e seguem os padrões visuais já implementados no projeto.
