# Norte — insights (Sub-projeto 6) — Design

> Spec do sexto sub-projeto do Echo. Depende dos Sub-projetos 3 (Dashboard e relatórios), 4 (Cartões e faturas) e 5 (Metas e planejamento), todos concluídos. Stack, arquitetura em camadas e modelo de dados vêm de `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md`.

## 1. Objetivo

Ligar o copiloto. Hoje o Echo é uma promessa em três painéis desabilitados — Dashboard, Cartões e Metas — e uma rota `/norte` que é um `<EmConstrucao />`. Este sub-projeto entrega o **motor de insights**: regras que leem os dados que o produto já calcula e produzem frases prontas sobre o dinheiro do usuário.

A Fundação adiou duas decisões até aqui, e ambas se resolvem neste spec: **como o Norte é implementado** (decisão 1) e **como ele se comporta quando não há nada de notável a dizer** (decisão 3).

Não entrega a tela do Echo inteira. O design do `Dashboard v2` modela quatro subsistemas independentes nela — insights, projeção de saldo, simulador de cenários e planos de ação. Este sub-projeto faz o primeiro, que é a base que os outros consomem, e deixa os demais como placeholder desabilitado. A decisão 2 trata do fatiamento.

## 2. Escopo

### Entra

| Bloco | Origem do dado |
|---|---|
| Motor de insights em `lib/copilot/` | derivado |
| Onze regras determinísticas sobre orçamento, cartão, meta e gasto | derivado |
| Painel "Echo" do Dashboard, preenchido | derivado |
| Painel "Echo — insights sobre seus cartões", preenchido | derivado |
| Painel "Recomendações" da tela de Metas, preenchido | derivado |
| Tela `/norte` com a lista completa de insights | derivado |
| Alerta de estouro de limite de orçamento | `Budget` |

O alerta de estouro é dívida herdada: o spec de Metas registrou que "notificar que um limite estourou é insight — Sub-projeto 6".

### Renderizado desabilitado, com "em breve"

Na tela `/norte`, seguindo o padrão que este projeto já aplicou quatro vezes (`BudgetCard` no Sub-projeto 3; `EchoPanel`, `EchoInsightsPanel` e `EchoRecommendations` nos Sub-projetos 3, 4 e 5):

- **Projeção de saldo** — saldo futuro com marcadores de salário e faturas → Sub-projeto 7
- **Simulador de cenários** — comprar, parcelar, reduzir, investir, antecipar → Sub-projeto 8
- **Planos de ação** e **memória do Echo** → Sub-projeto 9

### Fica de fora

Qualquer uso de LLM. Qualquer escrita no banco — este sub-projeto só lê. Configurações do copiloto (tom, insights proativos, briefing diário, alertas de assinatura ociosa), que o design coloca na tela de Configurações e pertencem ao sub-projeto dela. Notificações push ou por e-mail. Persistência de insights: eles são derivados a cada render, não armazenados.

Três regras candidatas ficaram fora por YAGNI, anotadas para quando houver demanda: parcelas comprometidas, maior gasto do mês, e meta sem aporte no mês.

## 3. Decisões

### Decisão 1 — Regras determinísticas, não LLM

A Fundação deixou isto explicitamente em aberto: "a decisão sobre sua implementação (LLM vs. regras determinísticas) ainda está em aberto".

São regras determinísticas, por três motivos. Os números ficam sempre corretos, porque saem das mesmas funções puras que alimentam as telas. Nenhum dado financeiro sai da máquina. E o resultado é testável nas bordas dos limiares, que é onde esse tipo de código quebra.

O próprio design já supunha isso. Os insights de cartão, no `Dashboard v2`, são escritos como comparação de limiar com fallback:

```js
busiestCard.usagePct >= 50
  ? { text: `${busiestCard.account} já usou ${busiestCard.usagePct}% do limite — vale acompanhar de perto.`, accent: attnText }
  : { text: `Nenhum cartão está perto do limite este mês. ...`, accent: posColor }
```

O custo é conhecido: os textos são gabaritos com números interpolados, não conversa. Quando isso apertar, a estrutura aceita um redator por cima sem mudar as regras — elas continuam achando os fatos.

### Decisão 2 — A tela do Echo vira quatro sub-projetos

O `Dashboard v2` modela na tela do Echo: `insights`, `echoProjectionMarkers`, `echoScenarios` com cinco modos de simulação, `echoPlans` e `echoMemory`. São subsistemas independentes — cada um com seu próprio modelo de dados, suas próprias regras e sua própria superfície.

Insights vêm primeiro porque fecham dívida visível em três telas prontas, resolvem a pendência herdada de Metas, e são a base factual que planos e simulações vão consumir. Projeção, simulador e planos viram os Sub-projetos 7, 8 e 9.

### Decisão 3 — O Echo sempre diz algo, menos quando não sabe nada

Cada família de regras tem um fallback positivo: sem estouro de orçamento, o insight diz que os limites estão sob controle. Painel vazio numa tela desenhada para tê-lo cheio parece defeito, não silêncio eloquente.

A exceção é a conta sem dados. Sem limites cadastrados, não há insight de orçamento — nem mesmo o positivo, que seria mentira. Quando todas as regras devolvem `null`, a tela mostra um estado vazio honesto convidando a cadastrar dados. É o caso que o design reservou no `hasNoInsights`.

### Decisão 4 — Catálogo com escopo, não uma função por painel

Cada regra declara em quais superfícies aparece. A alternativa — uma função por painel, espelhando o design — não tem onde acomodar uma regra que serve duas telas, e o estouro de orçamento é exatamente isso: cabe em Metas e no Dashboard. Com escopo declarado, a regra vive num lugar só, e `/norte` é a superfície sem filtro.

## 4. Arquitetura

```
lib/copilot/
  types.ts        Insight, Surface, Tone
  cards.ts        cards.test.ts       regras de cartão e fatura
  budgets.ts      budgets.test.ts     regras de limite por categoria
  goals.ts        goals.test.ts       regras de meta
  spending.ts     spending.test.ts    regras de gasto e categoria
  insights.ts     insights.test.ts    roda todas, ordena, filtra

components/copilot/
  InsightItem.tsx    InsightItem.test.tsx

app/(app)/norte/
  page.tsx        NorteView.tsx
```

Valem as restrições de `lib/finance/`: sem React, sem Prisma, funções totais, "hoje" sempre por parâmetro.

### O contrato

```ts
export type Surface = 'dashboard' | 'cartoes' | 'metas' | 'norte'
export type Tone = 'atencao' | 'neutro' | 'positivo'

export type Insight = {
  id: string
  surfaces: Surface[]
  tone: Tone
  text: string
}
```

O `tone` é semântico, não visual. A cor sai dele em `InsightItem`, o único lugar que faz essa tradução — `lib/` não conhece cor, do mesmo jeito que `lib/finance/` nunca conheceu. O `id` é estável (`budget-estourado`, `card-limite-alto`) para servir de `key` na renderização e de âncora nos testes.

Cada regra é `(entrada, hoje) => Insight | null`. O motor roda todas e descarta os `null`.

### Fluxo de dados

`computeInsights` recebe um objeto com o que `lib/finance/` já calculou — `BudgetUsage[]`, `GoalProgress[]`, `CardSummary[]`, comparativo de categorias, totais do mês — mais `hoje` e a `Currency` do perfil. Não consulta o banco e não recalcula nada.

Nenhuma página ganha consulta nova: cada uma já carrega os dados de que suas regras precisam. `/norte` é a única que busca de vários domínios ao mesmo tempo, num `Promise.all` no formato de `app/(app)/metas/page.tsx`.

O `text` sai com os números já formatados, via `formatMoney` de `lib/finance/money.ts` — puro, já usado em toda a base.

### Ordenação

`atencao`, depois `neutro`, depois `positivo`. Empate desfeito pela ordem de declaração das regras, que é determinística. O Dashboard mostra o primeiro — o design faz literalmente `insights.slice(0, 1)`.

## 5. O catálogo

### `budgets.ts` → metas, dashboard, norte

| id | dispara quando | tom |
|---|---|---|
| `budget-estourado` | algum `BudgetUsage` com `exceeded === true` | atenção |
| `budget-perto-do-teto` | `usagePct >= 80 && !exceeded` | atenção |
| `budget-sob-controle` | nenhum limite com `usagePct >= 80` | positivo |

Usar `exceeded` e não `available < 0`: são equivalentes hoje, mas `exceeded` é o campo que declara a intenção. E `usagePct` é **travado em 100 no estouro** — por isso o limiar de 80% precisa do `!exceeded`, senão um limite estourado dispararia as duas regras.

### `cards.ts` → cartões, norte

| id | dispara quando | tom |
|---|---|---|
| `card-limite-alto` | cartão com maior `usagePct` ≥ 50% | atenção |
| `card-limite-folgado` | nenhum cartão perto do teto (fallback do anterior) | positivo |
| `card-folga` | cartão com mais limite disponível | neutro |
| `card-fatura-proxima` | `daysUntil` da fatura ≤ 5 | atenção |

Os dois primeiros saem do design, inclusive o texto.

### `goals.ts` → metas, norte

| id | dispara quando | tom |
|---|---|---|
| `goal-atrasada` | alguma meta com `status === 'atrasada'` | atenção |
| `goal-proxima` | meta ativa mais próxima, via `compareGoalProximity` | positivo |

`GoalStatus` tem seis valores. Só `'atrasada'` dispara — `'semRitmo'` significa ausência de aportes para calcular ritmo, não atraso, e tratá-lo como alerta acusaria meta recém-criada. `'concluida'` fica fora de `goal-proxima`.

Reusa o comparador unificado na revisão final do Sub-projeto 5 — não introduz uma quarta ordenação de "meta mais próxima".

### `spending.ts` → dashboard, norte

| id | dispara quando | tom |
|---|---|---|
| `categoria-subiu` | maior alta percentual vs. mês anterior, via `compareCategories` | atenção |
| `saldo-do-mes` | sempre, via `computeTotals` — positivo se entradas > saídas, atenção caso contrário | ambos |

`saldo-do-mes` é um `id` só com dois desfechos: sempre produz texto, mudando de tom conforme o mês fechou no azul ou no vermelho. `card-limite-alto` e `card-limite-folgado` cobrem o mesmo tipo de bifurcação com dois `id`s distintos, porque o design escreve os dois textos como ramos de um ternário e convém poder ancorar cada um num teste.

`budget-sob-controle`, `card-limite-folgado` e `saldo-do-mes` são os fallbacks que garantem que uma conta com dados sempre tem o que mostrar.

## 6. Telas

### Os três painéis

Perdem `opacity-60`, `aria-disabled` e o selo "em breve", e passam a filtrar por superfície:

| arquivo | mostra |
|---|---|
| `app/(app)/dashboard/EchoPanel.tsx` | o primeiro insight de `dashboard` |
| `app/(app)/cartoes/EchoInsightsPanel.tsx` | todos os de `cartoes` |
| `app/(app)/metas/EchoRecommendations.tsx` | todos os de `metas` |

### `/norte`

Deixa de ser `<EmConstrucao />`. Server Component buscando de todos os domínios num `Promise.all`, com `NorteView` compondo a lista completa de insights e os placeholders desabilitados de projeção, simulador e planos.

A dívida visível se inverte: hoje são três painéis vazios em telas prontas; depois passa a ser uma tela nova com blocos marcados como futuros.

## 7. Casos limite e erros

**Conta nova.** Cada regra devolve `null` sem dados. Quando todas devolvem `null`, painéis e `/norte` mostram o estado vazio. É a única situação em que o Echo cala.

**Totalidade.** Funções puras nunca lançam; entrada vazia devolve `null`; divisão por zero devolve 0. Como `lib/copilot/` não faz I/O, não há erro de rede nem de banco a tratar ali.

**Relógio.** "Hoje" entra por parâmetro. É o que torna `card-fatura-proxima` testável sem congelar o tempo.

**Estado vazio é por superfície, não global.** Cada painel mostra sua própria mensagem quando *a lista filtrada dele* está vazia — o que pode acontecer enquanto outras telas estão cheias. Só `/norte`, que não filtra, afirma escassez global; por isso a cópia dele é a única que diz "ainda não tem dados suficientes". Os painéis dizem "Nada a comentar sobre X ainda", que é um fato local.

## 8. O conjunto: exemplos trabalhados

As seções anteriores definem cada regra **isoladamente**. Isso não basta: os defeitos que sobreviveram à primeira redação deste spec eram de **composição** — duas afirmações verdadeiras sozinhas que se anulam juntas. A que custou mais caro: a Decisão 3 prometia estado vazio para conta nova, e o catálogo dizia que `saldo-do-mes` dispara "sempre". Se sempre dispara, a lista nunca fica vazia, e o estado vazio é código morto. As duas frases passaram pela auto-revisão do spec, pela revisão humana, pelo plano e por seis revisões de task; só colidiram quando alguém criou uma conta de verdade.

Esta seção enumera, para contas concretas, **o que cada superfície mostra**. É o gabarito de aceitação: se a implementação divergir de qualquer linha abaixo, uma das duas está errada e a discrepância precisa ser resolvida antes do merge.

Lembretes para ler as tabelas: a ordenação é `atencao`, depois `neutro`, depois `positivo`, com empate desfeito pela ordem de declaração das famílias (orçamento, cartão, meta, gasto). O Dashboard mostra **apenas o primeiro** insight da sua superfície; Cartões, Metas e `/norte` mostram a lista inteira.

### A. Conta recém-criada — nada cadastrado

Sem limites, sem cartões, sem metas, sem transações.

| Superfície | Mostra |
|---|---|
| Dashboard | estado vazio |
| Cartões | estado vazio |
| Metas | estado vazio |
| `/norte` | estado vazio |

Todas as quatro famílias devolvem `[]`: as três primeiras por entrada vazia, `saldo-do-mes` porque não houve movimento (`totalIn` e `totalOut` ambos zero). **É a única conta em que o Echo cala em todas as telas** — e o caso que a Decisão 3 descreve.

### B. Um cartão, mais nada

Um cartão com fatura zerada e vencimento distante. Sem limites, metas ou transações.

| Superfície | Mostra |
|---|---|
| Dashboard | estado vazio |
| Cartões | `card-limite-folgado` |
| Metas | estado vazio |
| `/norte` | `card-limite-folgado` |

Repare na assimetria: **o Dashboard fica vazio enquanto Cartões tem conteúdo.** É legítimo — nenhuma regra de orçamento ou gasto tem o que dizer — e é por isso que a cópia dos painéis não pode afirmar escassez global.

`card-folga` não dispara: exige mais de um cartão, porque superlativo sobre conjunto de um repete a frase anterior.

### C. Dia 1 do mês, com limites cadastrados

Limites existem, mas ainda não houve nenhuma transação no mês.

| Superfície | Mostra |
|---|---|
| Dashboard | `budget-sob-controle` |
| Cartões | conforme os cartões |
| Metas | `budget-sob-controle`, mais o que as metas disserem |
| `/norte` | tudo acima |

O gasto é zero, então nenhum limite passou de 80% e o fallback positivo dispara. `saldo-do-mes` continua calado — não houve movimento. O Dashboard **não** fica vazio aqui, ao contrário do exemplo B.

### D. Uso corrente

Um limite em 85%, um cartão em 60% do limite, duas metas ativas no ritmo, mês fechando no azul, nenhuma categoria subindo 30%.

| Superfície | Mostra, em ordem |
|---|---|
| Dashboard | `budget-perto-do-teto` — e só ele |
| Cartões | `card-limite-alto` |
| Metas | `budget-perto-do-teto`, `goal-proxima` |
| `/norte` | `budget-perto-do-teto`, `card-limite-alto`, `goal-proxima`, `saldo-do-mes` |

O Dashboard recebe dois insights (`budget-perto-do-teto`, tom atenção, e `saldo-do-mes`, tom positivo) e mostra o primeiro. **É aqui que o desempate importa:** se orçamento e gasto empatassem em tom, a ordem de declaração das famílias decidiria — e é o que o teste de ordem por índice em `insights.test.ts` fixa.

`budget-perto-do-teto` aparecendo em duas telas com uma definição só é a Decisão 4 funcionando: a regra declara `['dashboard', 'metas', 'norte']` e não é duplicada em lugar nenhum.

### E. Conta em apuros

Um limite estourado, dois cartões — um em 90% do limite, outro folgado —, uma meta atrasada, fatura vencendo em três dias, mês no vermelho.

| Superfície | Mostra, em ordem |
|---|---|
| Dashboard | `budget-estourado` — e só ele |
| Cartões | `card-limite-alto`, `card-fatura-proxima`, `card-folga` |
| Metas | `budget-estourado`, `goal-atrasada`, `goal-proxima` |
| `/norte` | os cinco de atenção primeiro, depois `card-folga`, depois `goal-proxima` |

`budget-estourado` suprime `budget-perto-do-teto` e `budget-sob-controle`: a família de orçamento é cascata excludente, no máximo um insight. As outras três são aditivas.

`goal-proxima` (positivo) convive com `goal-atrasada` (atenção) — são fatos diferentes sobre metas diferentes, e o tom positivo cai para o fim da lista.

### Como usar esta seção

Ao acrescentar uma regra, **acrescente-a a estas cinco tabelas antes de escrever o plano.** Se alguma linha ficar difícil de preencher, é sinal de que a condição da regra nova depende de algo que a tabela não descreve — e é aí que as contradições de composição aparecem, quando ainda são baratas.

Os Sub-projetos 7, 8 e 9 vão empilhar projeção, simulador e planos na mesma tela. Cada um herda este gabarito e o estende.

## 9. Testes

| camada | cobre |
|---|---|
| regras | cada limiar nas duas bordas — 79% e 80% de orçamento, 49% e 50% de cartão, 5 e 6 dias de fatura — mais o fallback e o `null` de entrada vazia |
| motor | ordenação por tom, filtro por superfície, entrada vazia devolvendo `[]` |
| componentes | `InsightItem` traduzindo tom em cor; cada painel filtrando sua superfície |
| E2E | `/norte` listando insights com dados semeados; um painel preenchido no Dashboard |

Testar as duas bordas de cada limiar é o que impede a regressão clássica: trocar `>=` por `>` sem ninguém perceber.

## 10. Referência de design

`Dashboard v2.dc.html`, no projeto [Copiloto financeiro com IA](https://claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782) do Claude Design.

O `Dashboard v3.dc.html` também tem uma tela Echo desenhada, mas renomeia o produto para "Bússola" e reorganiza a navegação. Os seis sub-projetos anteriores foram construídos contra o v2, e o v2 segue como fonte de verdade. Adotar o v3 é uma decisão de redesign, com escopo próprio.
