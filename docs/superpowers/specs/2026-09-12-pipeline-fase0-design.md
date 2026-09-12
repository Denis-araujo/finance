# Pipeline de ingestão — Fase 0: extração, sem mudança de comportamento — Design

> Este documento cobre a Fase 0 do roadmap definido em `docs/superpowers/specs/2026-09-09-pipeline-enriquecimento-design.md` (seção 4). Arquitetura-alvo, contrato do pipeline e ordem das fases já foram decididos lá; este spec fecha o desenho concreto só da Fase 0.

## 1. Contexto

O roadmap de ingestão e enriquecimento (2026-09-09) identificou que o fluxo de importação hoje não existe como unidade nomeada: as etapas — parse, normalização, dedupe, match de regra, criação de parcela, persistência — estão encadeadas dentro de `app/api/importacoes/upload/route.ts` (~190 linhas), acopladas ao ciclo de uma requisição HTTP. Isso é o P1 do roadmap, e é pré-requisito de tudo o que vem depois: Fase 1 (`Merchant`), Fase 2 (`EnrichmentOrchestrator`), Fase 4 (processamento assíncrono) — todas precisam de um pipeline chamável fora de um Route Handler.

Esta fase entrega só a extração. Nenhum mecanismo novo de enriquecimento, nenhuma entidade nova, nenhuma mudança visível ao usuário — **o valor é arquitetural**: o pipeline passa a ser uma função pura, testável sem HTTP, que as fases seguintes estendem em vez de reescrever.

## 2. Escopo

### Entra

| Item | Observação |
|---|---|
| `lib/ingest/pipeline.ts` — `runIngestionPipeline` | Função pura: recebe linhas já parseadas + contexto + portas, devolve o que gravar |
| `lib/ingest/types.ts` | `Porta`, `ContextoIngestao`, `ResultadoIngestao`, `LinhaParaGravar` (realocado) |
| `lib/ingest/dedupe.ts` | Movido de `lib/import/dedupe.ts` — mesmo código, mesmos testes, só o caminho muda |
| `route.ts` como adaptador fino | Continua fazendo auth, parsing de `multipart/form-data`, checagem de posse e chamada ao parser de `lib/import/`; delega o resto ao pipeline |
| Teste de integração do pipeline sem HTTP | `lib/ingest/pipeline.test.ts` exercitando extrato, fatura com parcelamento, duplicata e linha sem categoria, com `Porta` fake em memória |

### Fora de escopo (fica para fases seguintes do roadmap)

- **`Merchant` / `MerchantKnowledge` / normalização de nome de estabelecimento.** Fase 1. `Porta` desta fase não tem `resolveMerchant` nem `getKnowledge` — só entra quando algo os alimentar.
- **`EnrichmentOrchestrator` / múltiplos providers / proveniência.** Fase 2. `ResultadoIngestao` desta fase não tem campo de proveniência — hoje só existe um mecanismo de categorização (`matchRuleDoTipo` sobre `CategoryRule` do usuário).
- **Loop de aprendizado (`recategorize` escrevendo `MerchantKnowledge`).** Fase 3.
- **`IngestionJob` / processamento assíncrono / Open Finance.** Fase 4. Esta fase não introduz fila nem worker — só prepara o terreno ao tornar o pipeline chamável fora do ciclo de requisição.
- **Mover `findOrCreateInstallment` para dentro da mesma `$transaction` de `createImportComLinhas` (P5).** Documentado no roadmap como prioridade baixa, anexado à fase que já tocar essa área. Esta fase preserva o comportamento atual (chamada sequencial, fora da transação) — não é regressão, é o que já existe hoje.
- **Módulo dedicado de validação (`lib/ingest/validation.ts`).** O roadmap lista `validateLinha` na estrutura-alvo final, mas hoje não existe validação *por linha* dispersa para consolidar: o parser já descarta linha malformada antes de `resultado.linhas` existir (fica em `lib/import/`, inalterado), e a checagem de `tipo` em `matchRuleDoTipo` é lógica de categorização, não validação — continua exatamente como está, só chamada de dentro do pipeline. Criar o módulo agora seria um stub sem comportamento real. Nasce quando uma fase futura tiver um critério de rejeição de verdade para colocar nele.
- **Qualquer regra de rejeição de linha nova.** Nenhuma linha bem formada passa a ser rejeitada nesta fase — o comportamento de hoje (toda linha vira `linhasParaGravar` ou `duplicada`) se mantém.

## 3. Arquitetura

Sem mudança de schema. Sem mudança de UX. `lib/import/` continua só com os parsers por formato e as regras de categoria — o roadmap já fixou que essa camada não muda (§2.3, decisão a preservar).

```
lib/import/                       INALTERADO
  nubankExtrato.ts  nubankFatura.ts   parsers por formato
  categoryRules.ts                    matchRule, matchRuleDoTipo
  parcelamento.ts                     parseInstallmentLabel

lib/ingest/                       NOVO
  types.ts          Porta, ContextoIngestao, ResultadoIngestao, LinhaParaGravar
  dedupe.ts         movido de lib/import/dedupe.ts (mesmo código, mesmos testes)
  pipeline.ts       runIngestionPipeline(linhas, contexto, portas) → ResultadoIngestao
  pipeline.test.ts  fluxo inteiro, sem HTTP, Porta fake em memória

app/api/importacoes/upload/
  route.ts          adaptador: auth → form/posse → parser (lib/import/) → runIngestionPipeline
                     → createImportComLinhas (lib/db/imports.ts, inalterado) → resposta
```

### Contrato do pipeline

```ts
// lib/ingest/types.ts

/** Funções de I/O injetadas pelo chamador — mantém o pipeline puro. */
type Porta = {
  buscarExistentesNoPeriodo: (
    userId: string,
    destino: DestinoImportacao,
    de: Date,
    ate: Date,
  ) => Promise<TransacaoExistente[]>
  listUserRules: (userId: string) => Promise<(RegraAplicavel & { tipoCategoria: string })[]>
  findOrCreateInstallment: (args: FindOrCreateInstallmentArgs) => Promise<string>
}

type ContextoIngestao = {
  userId: string
  destino: DestinoImportacao   // { accountId } | { creditCardId }, o XOR que lib/db/imports.ts já modela
  tipoImportacao: 'extrato' | 'fatura'
}

type ResultadoIngestao = {
  linhasParaGravar: LinhaParaGravar[]
  duplicadas: number
}

async function runIngestionPipeline(
  linhas: LinhaImportada[],
  contexto: ContextoIngestao,
  portas: Porta,
): Promise<ResultadoIngestao>
```

`Porta`, `ContextoIngestao` e `ResultadoIngestao` levam só o que esta fase produz. Fases seguintes **estendem** estes tipos (campos novos, nunca quebra dos existentes) conforme Merchant, providers e proveniência forem entrando — decisão tomada para não promover um contrato com campos que nada alimenta ainda.

### O que o Route Handler mantém

- `auth()` e a checagem de posse (conta/cartão pertence ao `userId`) — são responsabilidade de sessão/HTTP, não do pipeline.
- Leitura do `multipart/form-data` e validação dos campos (`tipoImportacao`, `destinoId`, tamanho do arquivo).
- A chamada ao parser (`parseNubankExtrato` | `parseNubankFatura`) — `lib/import/` não muda, e o pipeline recebe linhas já parseadas.
- A chamada a `createImportComLinhas` depois do pipeline devolver `linhasParaGravar` — a persistência fica **fora** do pipeline (ver seção 4), preservando a regra da Fundação de que só `lib/db/` fala com o banco.
- Montagem de `ContextoIngestao` e das implementações reais de `Porta` (as mesmas funções de `lib/db/` que o handler já importa hoje).

## 4. Fluxo de dados

```
route.ts (adaptador)
  1. auth() + checagem de posse (Account/CreditCard)
  2. arquivo.text() → parseNubankExtrato | parseNubankFatura
     → se resultado.ok === false: responde 400, pipeline nunca é chamado
  3. monta ContextoIngestao + Porta (implementações reais)
  4. runIngestionPipeline(resultado.linhas, contexto, portas)
       │
       ▼  (lib/ingest/ — sem I/O direto, só o que Porta injeta)
     parseInstallmentLabel, só em fatura      (lib/import/parcelamento.ts, chamado pelo pipeline)
     intervaloDeDatas + portas.buscarExistentesNoPeriodo
     dedupe → { novas, duplicadas }           (dedupe.ts)
     portas.listUserRules + matchRuleDoTipo → categoryId por linha
     loop sequencial: portas.findOrCreateInstallment quando há parcela
       (sequencial, não Promise.all — mesmo motivo de hoje: findOrCreateInstallment
       é findFirst+create sem constraint única; ver comentário em route.ts)
     → devolve { linhasParaGravar, duplicadas }
  5. createImportComLinhas(linhasParaGravar, ...)   (lib/db/imports.ts, inalterado, fora do pipeline)
  6. responde { ok, importId, resumo: { importadas, duplicadas, malformadas } }
```

A persistência ficar fora do pipeline é o que permite o job runner da Fase 4 reusar o **mesmo** `runIngestionPipeline` sem herdar a gravação síncrona de hoje (o roadmap, §3.2, fixa essa fronteira para toda fase futura).

## 5. Tratamento de erros

- `runIngestionPipeline` **não rejeita nem lança pela própria lógica** — segue o padrão do projeto de funções puras totais (Fundação, Cartões, Metas, Norte já seguem isso). Toda linha que entra sai como `linhasParaGravar` (com ou sem `categoryId`) ou é contada em `duplicadas`. Não existe hoje critério que rejeite uma linha bem formada — isso só nasce quando uma fase futura tiver um módulo de validação de verdade para introduzir. Isso não cobre `portas.*` (I/O injetado): uma rejeição vinda de lá se propaga sem `try/catch` dentro do pipeline — mesma exposição que o `route.ts` já tinha antes desta fase.
- Erros de parse (`resultado.ok === false`) continuam tratados no `route.ts`, antes de chamar o pipeline — resposta 400, igual a hoje.
- Erro de persistência (`createImportComLinhas` falha) continua tratado no `route.ts`, no mesmo `try/catch` de hoje — resposta 500. O comentário existente sobre `findOrCreateInstallment` rodar fora da transação atômica (P5 do roadmap) se move junto para o novo local, sem mudança de conteúdo.
- A checagem de posse (conta/cartão pertence ao usuário) continua no `route.ts`, antes de chamar o pipeline — não é responsabilidade do pipeline validar acesso, só transformar linhas.

## 6. Testes

- **Todos os testes atuais continuam passando**, com ajuste só de caminho de import (`lib/import/dedupe` → `lib/ingest/dedupe` em `dedupe.test.ts` e em quem o importa).
- **Novo teste de integração**, `lib/ingest/pipeline.test.ts`: exercita `runIngestionPipeline` inteiro, sem subir HTTP, com `Porta` fake em memória (sem Prisma). Casos:
  - extrato simples, sem parcelamento, sem duplicata;
  - fatura com parcelamento (`Parcela N/M` limpo da descrição, `installmentId` resolvido via `findOrCreateInstallment` fake);
  - linha duplicada contra uma "existente" devolvida pela `Porta` fake;
  - linha sem `CategoryRule` que a alcance (`categoryId: null`).
- `app/api/importacoes/upload/route.test.ts`, que já existe e bate no endpoint real, muda pouco — continua batendo no endpoint; o handler ficando curto também o torna um teste de fumaça razoável do adaptador. `e2e/importacao.spec.ts` não muda: é E2E de ponta a ponta, não conhece a divisão interna do handler.

## 7. Fonte de verdade

- Roadmap e arquitetura-alvo completa: `docs/superpowers/specs/2026-09-09-pipeline-enriquecimento-design.md`.
- Arquitetura em camadas, regra de `lib/db/` como único ponto de Prisma: `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md`.
- Fluxo de importação atual (parsers, dedupe, regras, confirmação atômica): `docs/superpowers/specs/2026-07-26-importacao-design.md`.
- Código de referência do fluxo atual: `app/api/importacoes/upload/route.ts`, `lib/import/`, `lib/db/imports.ts`.
