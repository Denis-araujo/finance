# Cartões e faturas (Sub-projeto 4) — Design

> Spec do quarto sub-projeto do Echo. Depende do Sub-projeto 1 (Núcleo financeiro), concluído. Aproveita o que os Sub-projetos 2 (Importação) e 3 (Dashboard e relatórios) já entregaram, mas não depende deles para funcionar.

## 1. Objetivo

Transformar `/cartoes` — hoje um `<EmConstrucao />` — na tela desenhada em `Dashboard v2.dc.html`: fatura aberta por cartão, uso do limite, datas de fechamento e vencimento, parcelas futuras e um resumo geral.

Fecha um ciclo que está aberto no produto: a Importação (Sub-projeto 2) já aceita fatura de cartão em CSV e grava as transações, mas não existe nenhuma tela onde esse dado apareça. O usuário importa e o dado some de vista.

**Nenhuma mudança de schema Prisma.** `CreditCard` e `Installment` já existem desde a Fundação e têm todos os campos necessários — `Installment` nunca foi usado até aqui, e `splitInstallments()` (em `lib/finance/money.ts`) foi escrito na Fundação para este sub-projeto.

## 2. Escopo

### Entra

| Bloco | Origem do dado |
|---|---|
| Resumo geral: total das faturas, limite disponível, próximo vencimento, comprometido em parcelas | derivado |
| Seus cartões: fatura aberta, barra de uso do limite, "fecha DD", "vence em X", tag "atenção" | derivado |
| Parcelas futuras: descrição, cartão, "parcela N/M", restante, valor | `Installment` |
| Modal "+ Adicionar cartão" | novo |
| Detecção de `— Parcela N/M` na importação de fatura | novo, em `lib/import/` |

### Renderizado desabilitado, com "em breve"

- **Painel "Echo — insights sobre seus cartões"** → Sub-projeto 6. Mesmo padrão do `BudgetCard`/`EchoPanel` do Sub-projeto 3: o layout do design fica fiel desde já e o sub-projeto dono preenche depois.

### Fora de escopo (decidido com o usuário nesta sessão)

- **Marcar fatura como paga.** Não existe no design nem tem onde morar no schema, já que a fatura é derivada (ver decisão 1). Exigiria o modelo materializado que foi descartado.
- **Navegar por faturas passadas ou futuras.** O design mostra uma fatura por cartão — a aberta. Um seletor de mês seria UI inventada.
- **Editar ou arquivar cartão.** O design só tem o botão de adicionar. `CreditCard.arquivado` existe no schema mas fica sem interface, como `Account.arquivada` ficou no Sub-projeto 1.
- **Parcelamento em faturas que não usem a convenção `Parcela N/M`.** A detecção é sobre o formato do Nubank, validado contra um export real. Outro banco com outra convenção precisa de um detector próprio — a arquitetura acomoda (ver decisão 4), mas não está no escopo.
- **Gerar parcelas futuras como transações.** Ver decisão 3.

## 3. Arquitetura

Segue a regra da Fundação: `lib/finance/` é puro (não importa React nem Prisma), `lib/db/` é o único lugar que fala com o banco, componentes nunca chamam Prisma direto.

Vale a convenção de idioma já estabelecida no Sub-projeto 3: **português apenas no que o usuário lê** (texto de interface, rótulos, rotas); funções, tipos, variáveis e nomes de arquivo em inglês. Comentários seguem em português. Os campos do schema Prisma permanecem em português — são o schema, fora de escopo.

```
lib/finance/
  invoice.ts        ciclo da fatura: fechamento, vencimento, janela da fatura aberta
  creditCards.ts    computeCardSummary, computeCardsOverview
  installments.ts   remainingInstallments, committedAmount

lib/import/
  parcelamento.ts   parseInstallmentLabel(descricao)

lib/db/
  creditCards.ts    listCreditCards, createCreditCard
  installments.ts   listInstallments (com a contagem de parcelas já vistas),
                    findOrCreateInstallment
```

### Por que `invoice.ts` isolado

O ciclo de fatura é usado em três lugares: o valor da fatura de cada cartão, o "próximo vencimento" do resumo geral, e a janela de datas que a consulta ao banco precisa cobrir. Se a regra de fechamento ficar duplicada entre eles, divergem na virada do mês — exatamente o bug que o Sub-projeto 3 evitou concentrando as fronteiras de data em `period.ts`. `invoice.ts` reaproveita `period.ts` em vez de reimplementar aritmética de data.

### Onde o estado vive

**`/cartoes` é Server Component**, como o Dashboard: carrega, agrega com funções puras e renderiza. A única interação que muda dado é o modal "+ Adicionar cartão", que é Client Component e chama uma Server Action — mesmo padrão de `criarTransacao` (Sub-projeto 1).

## 4. Decisões

### Decisão 1 — A fatura é derivada, não uma tabela

Não existe modelo `Invoice` e não será criado. "A fatura aberta" é o conjunto de transações do cartão dentro da janela do ciclo corrente, calculado por função pura a cada render.

O caminho descartado foi materializar uma tabela `Invoice` com status (aberta/fechada/paga) e valor total. Ela permitiria marcar fatura como paga e guardar histórico imutável, mas exige migração, um processo que fecha faturas na virada do ciclo, e cria a classe de bug em que o valor materializado sai de sincronia com as transações que o originaram — depois de uma reimportação, por exemplo. Derivar mantém uma única fonte da verdade.

O custo aceito: sem tabela, não há onde registrar "fatura paga". Por isso pagamento de fatura está fora de escopo, e não é uma omissão acidental.

### Decisão 2 — O ciclo da fatura

A regra não está no design; foi definida nesta sessão.

**Janela da fatura aberta:** transações com data posterior ao último fechamento e até o próximo fechamento, inclusive. Com `diaFechamento = 20` e hoje sendo 28 de julho, a fatura aberta cobre de 21/jul a 20/ago.

**Vencimento:** o `diaVencimento` seguinte ao fechamento daquela fatura. Com `diaVencimento = 27` e fechamento em 20/ago, vence 27/ago. Quando `diaVencimento < diaFechamento`, o vencimento cai no mês **seguinte** ao do fechamento — é o caso de fechar dia 28 e vencer dia 5.

**Dia inexistente no mês:** `diaFechamento = 31` em fevereiro fecha no último dia real do mês (28 ou 29). A técnica é a mesma de `endOfMonth` no Sub-projeto 3: `Date.UTC(ano, mes + 1, 0)` já entrega o último dia, e o dia efetivo é `Math.min(diaConfigurado, ultimoDiaDoMes)`.

**Fuso:** todas as fronteiras em UTC, "hoje" via `todayLocal()`. Mesma regra e mesma razão do Sub-projeto 3 — getters locais deslocam o dia em fusos negativos como o do Brasil, e aqui isso jogaria uma compra para a fatura errada.

**Valor da fatura:** soma das `DESPESA` menos a soma das `RECEITA` dentro da janela. Numa fatura de cartão, `RECEITA` é estorno ou pagamento recebido (o parser da Importação já converte assim: valor negativo no CSV vira `RECEITA`), e ambos reduzem o que se deve. `TRANSFERENCIA` não entra — a Importação nunca produz esse tipo, e uma transferência lançada manualmente num cartão não é gasto de fatura.

**Só transações `CONFIRMADA`.** Mesma regra do Sub-projeto 3, pela mesma razão: uma linha importada e ainda não revisada não pode inflar a fatura antes de o usuário aprovar o lote. Uma fatura que muda de valor ao abrir a tela de revisão seria incompreensível.

### Decisão 3 — Parcelas futuras não viram transações

Ao detectar `Parcela 2/5`, sabemos que faltam três. Elas **não** são gravadas como `Transaction` com data futura.

Só as parcelas que de fato chegaram na fatura importada existem como transação. "Parcelas futuras" e "Comprometido em parcelas" são calculados a partir do registro `Installment`.

A razão é o Sub-projeto 3: as agregações de Dashboard e Relatórios somam transações. Gravar projeções misturaria gasto realizado com previsto em "Despesas totais", "Fluxo de caixa" e "Distribuição por categoria", sem que nada na tela indicasse a mistura. A alternativa de gravar com um status próprio (`PREVISTA`, ignorado nas agregações) resolveria isso, mas exige migração de schema e revisar todos os filtros de status já escritos — custo alto para um ganho que o design não pede.

O custo aceito: a fatura dos próximos meses não nasce pré-preenchida com as parcelas já conhecidas. Ela se preenche quando a fatura daquele mês for importada.

### Decisão 4 — A detecção de parcelamento vive em `lib/import/`, separada do parser do banco

`parseInstallmentLabel(descricao)` é uma função pura nova, própria, e **não** parte de `parseNubankFatura`.

A detecção é análise de texto sobre a descrição — mesma natureza de `matchRule`, que já é separado pela mesma razão. Embutir no parser do Nubank amarraria a convenção de parcelamento ao formato de um banco; a convenção `Parcela N/M` aparece em faturas de outros bancos, então separada ela é reaproveitável quando entrar um segundo parser.

O Route Handler continua só orquestrando: parseia → detecta parcela → agrupa em `Installment` → grava.

### Decisão 5 — A chave de agrupamento de uma compra parcelada

Duas parcelas da mesma compra chegam em faturas de meses diferentes, em importações separadas. O agrupamento precisa sobreviver a isso, então não pode acontecer só dentro de um arquivo.

**Chave adotada:** `(creditCardId, descrição limpa, total de parcelas)`. "Descrição limpa" é a descrição sem o sufixo ` - Parcela N/M`. Antes de criar um `Installment`, busca-se um existente com essa chave; se houver, a transação nova aponta para ele.

`primeiraData` é inferida recuando `parcelaAtual - 1` meses a partir da data da linha. Numa compra detectada a partir da parcela 3/5 em julho, a primeira parcela foi em maio.

`valorTotal` também é inferido, porque a fatura só informa o valor de uma parcela: `valorTotal = valorDaParcela × totalDeParcelas`. É uma estimativa — parcelas com centavos desiguais (o resto que `splitInstallments` joga na primeira) fazem o total real diferir em alguns centavos. O erro é limitado a menos de um centavo por parcela e não afeta nenhum saldo, já que `valorTotal` só alimenta exibição.

`installmentAmount` (valor de uma parcela) sai de `valorTotal / numeroParcelas`, e `seenCount` é a **contagem de transações já vinculadas àquele `Installment`** — por isso `listInstallments` devolve essa contagem junto, e não apenas os campos da tabela.

**Risco aceito e registrado:** duas compras distintas, na mesma loja, com o mesmo número de parcelas, feitas em meses diferentes, seriam fundidas num único `Installment` — o contador de parcelas ficaria errado. É raro, o estrago é pequeno e localizado, e a alternativa (pedir confirmação do usuário na tela de revisão da importação) encareceria bastante um fluxo que hoje é de um clique.

### Decisão 6 — A detecção só roda em importação de fatura

`parseInstallmentLabel` é aplicado apenas quando `tipoImportacao === 'fatura'`. Uma descrição contendo "Parcela 2/5" num extrato de conta corrente é coincidência textual, não uma compra parcelada de cartão — e um `Installment` precisa de um `creditCardId`, que a importação de extrato não tem.

### Decisão 7 — A tag "atenção" do cartão usa 80% do limite

O design tem `card.needsAttention` mas não define o gatilho. Regra adotada: uso do limite **≥ 80%**.

Como o limiar de 30% do Sub-projeto 3, é um número escolhido e não derivado. Fica numa constante única, fácil de ajustar.

### Decisão 8 — O modal "+ Adicionar cartão" é implementado, seguindo padrões existentes

O botão existe no design (`Dashboard v2.dc.html:755`) mas é um elemento estático, sem handler — o fluxo por trás não foi desenhado.

Ele é implementado mesmo assim, porque **hoje não existe nenhuma forma de criar um cartão no aplicativo**: só o script de seed. Sem isso, `/cartoes` fica permanentemente vazia para qualquer usuário real e a importação de fatura fica inutilizável, já que não há destino a escolher. É uma situação diferente dos outros placeholders desabilitados, que apenas adiam funcionalidade sem travar o resto.

O modal reaproveita a linguagem visual já estabelecida no projeto — o modal de Nova transação e o de Categorias e regras — em vez de inventar padrão novo. Campos, todos vindos do schema: nome, bandeira (opcional), conta vinculada, limite, dia de fechamento e dia de vencimento.

## 5. Estrutura de arquivos

```
lib/finance/
  invoice.ts            invoice.test.ts
  creditCards.ts        creditCards.test.ts
  installments.ts       installments.test.ts

lib/import/
  parcelamento.ts       parcelamento.test.ts

lib/db/
  creditCards.ts        creditCards.test.ts      (integração)
  installments.ts       installments.test.ts     (integração)

app/(app)/cartoes/
  page.tsx                    Server: carrega → agrega → compõe
  CardsSummary.tsx            4 KPIs do topo
  CreditCardItem.tsx          fatura, barra de limite, fecha/vence, atenção
  UpcomingInstallments.tsx    lista de parcelas futuras
  EchoInsightsPanel.tsx       desabilitado, "em breve"
  NewCardModal.tsx            Client Component
  actions.ts                  criarCartao (Server Action)

app/api/importacoes/upload/
  route.ts                    (modificar) detecta parcelamento antes de gravar

e2e/
  cartoes.spec.ts
```

`CardsSummary` **não** reaproveita o `SummaryCard` do Dashboard: aquele tem detalhamento por instituição e um formato próprio de card grande. Aqui são quatro indicadores simples, mais próximos do `PeriodSummary` do Relatórios. Forçar o reuso encheria o componente do Dashboard de props condicionais para servir dois layouts diferentes.

## 6. Contratos das funções puras

Como `lib/finance/` não importa Prisma, cada módulo declara os tipos que consome — mesmo padrão de `AccountBalance`/`AggregableTransaction` no Sub-projeto 3.

```ts
// tipos de domínio
export interface CreditCardInput {
  id: string
  name: string
  limit: number
  closingDay: number
  dueDay: number
}

export interface CardTransaction {
  creditCardId: string
  date: Date
  amount: number
  kind: 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA'
}

// invoice.ts
export interface InvoiceCycle {
  /** Primeiro instante da janela da fatura aberta (UTC). */
  from: Date
  /** Data de fechamento desta fatura (UTC). */
  closesOn: Date
  /** Data de vencimento correspondente (UTC). */
  dueOn: Date
}

export function currentInvoiceCycle(card: CreditCardInput, today: Date): InvoiceCycle
export function daysUntil(date: Date, today: Date): number

// creditCards.ts
export interface CardSummary {
  cardId: string
  invoiceTotal: number
  usagePct: number
  available: number
  needsAttention: boolean
  cycle: InvoiceCycle
}

export interface CardsOverview {
  totalInvoices: number
  totalAvailable: number
  totalCommitted: number
  nextDue: { cardId: string; dueOn: Date } | null
}

export function computeCardSummary(
  card: CreditCardInput, transactions: CardTransaction[], today: Date,
): CardSummary

export function computeCardsOverview(
  summaries: CardSummary[], committed: number,
): CardsOverview

// installments.ts
export interface InstallmentInput {
  id: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  /** Quantas parcelas já apareceram como transação. */
  seenCount: number
}

export interface UpcomingInstallment {
  id: string
  description: string
  creditCardId: string
  nextNumber: number
  totalCount: number
  remainingCount: number
  remainingAmount: number
  installmentAmount: number
}

export function upcomingInstallments(items: InstallmentInput[]): UpcomingInstallment[]
export function committedAmount(items: InstallmentInput[]): number

// lib/import/parcelamento.ts
export interface InstallmentLabel {
  /** Descrição sem o sufixo " - Parcela N/M". */
  cleanDescription: string
  current: number
  total: number
}

export function parseInstallmentLabel(descricao: string): InstallmentLabel | null
```

Todas são **totais**: nunca lançam. Entrada vazia devolve estrutura zerada, e percentual sobre limite zero devolve `0` — mesmo cuidado de `computeCategoryExpenseShares`.

`parseInstallmentLabel` devolve `null` quando não há parcelamento, seguindo a convenção de `matchRule` (resultado ausente é caso esperado, não erro).

## 7. Estados vazios

**Usuário sem nenhum cartão é o caso mais comum**, não a exceção — hoje nenhum usuário real consegue ter um. A tela precisa convidar a adicionar o primeiro cartão, não mostrar uma grade vazia.

| Bloco | Vazio |
|---|---|
| Resumo geral | Indicadores zerados; "Próximo vencimento" mostra "—" |
| Seus cartões | Convite para adicionar o primeiro cartão |
| Cartão sem transações no ciclo | Fatura R$ 0,00 e barra de limite vazia — não é erro |
| Parcelas futuras | "Nenhuma compra parcelada" |

## 8. Tratamento de erro

As funções puras não lançam. Restam dois pontos:

- **`page.tsx`** — sem sessão o middleware redireciona para `/login`; perfil ausente segue o padrão `perfil!` já usado nas telas existentes.
- **Server Action `criarCartao`** — valida que `accountId` pertence ao usuário, pela mesma razão de `createTransaction`: sem a checagem, uma chamada direta à ação poderia pendurar um cartão numa conta de outro usuário e expor o nome dela na interface. Valida também que `diaFechamento` e `diaVencimento` estão entre 1 e 31 e que `limite` é positivo — no servidor, não apenas no `<input>`.

## 9. Testes

| Camada | Ferramenta | Cobre |
|---|---|---|
| Unitário puro | Vitest, sem banco | `invoice`, `creditCards`, `installments`, `parcelamento` |
| Componente | Testing Library | Estado vazio, tag de atenção, painel Echo desabilitado, validação do modal |
| Integração | Vitest + Postgres | `lib/db/creditCards.ts` e `installments.ts`: posse por `userId`, find-or-create sem duplicar |
| E2E | Playwright | Adicionar cartão → importar fatura com parcelas → ver fatura e parcelas futuras |

Casos que merecem teste nomeado, por serem onde a lógica erra:

- Fechamento dia 31 em fevereiro cai no último dia real do mês (decisão 2)
- `diaVencimento < diaFechamento` faz o vencimento cair no mês seguinte (decisão 2)
- Transação exatamente no dia do fechamento entra na fatura que fecha, não na seguinte (decisão 2)
- Estorno (`RECEITA`) na fatura reduz o valor devido, em vez de somar (decisão 2)
- Transação `PENDENTE_REVISAO` não entra no valor da fatura (decisão 2)
- Importar `Parcela 3/5` quando já existe o `Installment` da `2/5` anexa ao mesmo registro, não cria um segundo (decisão 5)
- `primeiraData` inferida recuando `atual - 1` meses (decisão 5)
- Descrição com "Parcela 2/5" em importação de **extrato** não cria `Installment` (decisão 6)
- Parcelas futuras não aparecem como `Transaction` (decisão 3)
- Uso do limite exatamente em 80% já liga a tag "atenção"; 79% não liga (decisão 7)
- Cartão com limite zero não divide por zero no percentual de uso (seção 6)

## 10. Fonte de verdade do design

`Dashboard v2.dc.html`, no projeto [Copiloto financeiro com IA](https://claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782) do Claude Design:

| Tela | Linhas |
|---|---|
| Cartões | 723–894 |

Cores, espaçamentos e textos saem de lá. O modal "+ Adicionar cartão" não tem desenho (ver decisão 8) e segue os padrões visuais dos modais já implementados no projeto.
