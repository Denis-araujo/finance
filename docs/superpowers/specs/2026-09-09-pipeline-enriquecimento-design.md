# Pipeline de ingestão e enriquecimento — Architecture Review e roadmap

**Data:** 2026-09-09
**Status:** Em revisão (design)
**Escopo deste documento:** revisão da arquitetura atual de ingestão de transações, comparação com a arquitetura-alvo proposta e um roadmap de evolução incremental. **Não** entrega código — cada fase do roadmap recebe depois seu próprio ciclo spec → plano → implementação.

> Stack, arquitetura em camadas e modelo de dados vêm de `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md`. O fluxo de importação atual está especificado em `docs/superpowers/specs/2026-07-26-importacao-design.md`. A decisão de "IA como regras determinísticas" está em `docs/superpowers/specs/2026-08-03-norte-insights-design.md`.

---

## 1. Método

Este documento segue o formato de uma Architecture Review: primeiro entende o que existe, depois compara com o que se quer, e só então recomenda. As recomendações priorizam **evolução aditiva** — reaproveitar a estrutura atual, propor pequenos passos, evitar refatoração grande sem um problema concreto que a justifique. Onde algo já está bem implementado, o documento diz explicitamente para manter.

### Objetivos arquiteturais que guiam as recomendações

1. IA é um detalhe de implementação. Nenhuma parte da aplicação depende de um modelo específico.
2. O custo de IA cai ao longo do tempo, por aprendizado e reutilização de conhecimento.
3. Cada unidade tem uma responsabilidade (SRP).
4. O sistema é desacoplado, testável e escalável.
5. Novo mecanismo de enriquecimento entra sem alterar o fluxo principal.
6. Suporta processamento em lote de milhares de transações.
7. Toda decisão prioriza simplicidade, manutenção e evolução futura.

### Escopo confirmado com o time (2026-09-09)

| Pergunta | Decisão |
|---|---|
| Entregável desta sessão | Só o documento de review + roadmap. Cada fase vira spec/plano depois. |
| Postura sobre LLM | Construir a abstração de providers e o orquestrador agora; entregar só providers determinísticos. A primeira chamada real a modelo (local ou Claude) é uma fase futura com escopo próprio. |
| `Merchant` como entidade | Sim. Entra `Merchant` + `MerchantKnowledge` no schema. |
| Processamento assíncrono / lote | Dentro do escopo desta evolução (Open Finance está próximo no roadmap). |
| Formato do pipeline | Estágios nomeados compostos por funções puras + um orquestrador (Abordagem A). Não classes com injeção de dependência. |

---

## 2. Estado atual

### 2.1 O fluxo de ingestão hoje

Não existe um "pipeline" como unidade nomeada. As etapas estão encadeadas dentro de `app/api/importacoes/upload/route.ts` (~190 linhas), acopladas ao ciclo de uma requisição HTTP:

```
POST /api/importacoes/upload
  auth() + checagem de posse (Account ou CreditCard)
  arquivo.text()
  parseNubankExtrato | parseNubankFatura            → { linhas: LinhaImportada[], malformadas }
  parseInstallmentLabel (só fatura)                 → limpa " - Parcela N/M" da descrição, marca a parcela
  intervaloDeDatas + buscarExistentesNoPeriodo      → transações já gravadas no destino, no período do arquivo
  filtrarDuplicatas                                 → { novas, duplicadas }
  listCategoryRules + matchRuleDoTipo (por linha)   → categoryId | null
  findOrCreateInstallment (loop sequencial)         → installmentId
  createImportComLinhas ($transaction)              → Import + Transaction[] em PENDENTE_REVISAO
  redirect /importacoes/[id]
  ── usuário revisa: recategorizarLinha / excluirLinha ──
  confirmImport ($transaction)                      → status CONFIRMADA + ajuste de Account.saldoAtual
```

### 2.2 Responsabilidades da arquitetura proposta × onde estão hoje

| Responsabilidade proposta | Onde está hoje | Estado |
|---|---|---|
| **ImportService** | `route.ts`, inline | Implícito, acoplado ao HTTP |
| **ParserService** | `lib/import/nubankExtrato.ts`, `nubankFatura.ts` | **Bem implementado.** Puro, isolado, um módulo por formato, testado com fixture |
| **NormalizationService** | Parcial: `parseValorCsv`, `parseDataIso`, `dividirCamposCsv`, `parseInstallmentLabel` | **Parcial.** Normaliza valor, data e rótulo de parcela. **Não** normaliza nome de estabelecimento |
| **TransactionValidationService** | Disperso: parser descarta linha malformada; zod no route; checagem de `tipo` em `matchRuleDoTipo` e `createTransaction` | Presente, porém espalhado por três camadas |
| **DuplicateDetectionService** | `lib/import/dedupe.ts` (`chaveDuplicata`, `filtrarDuplicatas`, `intervaloDeDatas`) + `buscarExistentesNoPeriodo` | **Bem implementado.** Puro, testado nas bordas |
| **MerchantResolverService** | — | **Inexistente** |
| **EnrichmentOrchestrator** | — | **Inexistente** |
| ↳ RuleProvider (regra de sistema) | — | Inexistente (não há regra que não seja do usuário) |
| ↳ UserRuleProvider | `lib/import/categoryRules.ts` (`matchRule`, `matchRuleDoTipo`) + modelo `CategoryRule` | **Existe.** É o único provider. "Contém, sem diferenciar maiúsculas"; padrão mais longo vence; filtra por `tipo` da categoria |
| ↳ KnowledgeBaseProvider | — | Inexistente |
| ↳ LocalModelProvider / ClaudeProvider / ExternalProvider | — | Inexistente. **Não há nenhuma integração com LLM no projeto** |
| **TransactionClassificationService** | Fundido no match de regra (a categoria sai do `matchRuleDoTipo`) | Não separado do enriquecimento |
| **TransactionPersistenceService** | `lib/db/imports.ts` (`createImportComLinhas`, `confirmImport`, `deleteImportRow`) | **Bem implementado.** Atômico (`$transaction`), idempotente (`updateMany … where status`) |

### 2.3 Decisões arquiteturais já tomadas — todas a preservar

1. `lib/finance/` e `lib/import/` são **puros**: não importam React nem Prisma. (Fundação §4)
2. `lib/db/` é o **único** lugar que fala com o banco. Server Actions orquestram. Route Handlers só existem para o que precisa ser HTTP de verdade — upload de arquivo, exportação. (Fundação §6)
3. Dinheiro é `Int` em centavos, sempre positivo; o sinal vira `tipo`. (Fundação, decisão 1)
4. Transação importada nasce `PENDENTE_REVISAO`; o usuário revisa e confirma; a gravação é atômica. (Fundação, decisão 4; Importação §6)
5. Deduplicação em nível de aplicação, chave `dia + valor + descrição`, sem constraint única (um usuário, upload manual, um arquivo por vez). (Importação §7)
6. Processamento **síncrono** dentro da requisição de upload; a spec registra que a migração para assíncrono seria "localizada no Route Handler". (Importação §4)
7. A inteligência do Norte é **regra determinística**, sem LLM, sem dado saindo da máquina — "quando isso apertar, a estrutura aceita um redator por cima sem mudar as regras". (Norte, decisão 1)
8. Insights são derivados a cada render, não persistidos; cada regra é `(entrada, hoje) => Insight | null`. (Norte §4)

### 2.4 Pontos fortes — manter explicitamente

| O que | Por que preservar |
|---|---|
| **Parsers isolados por formato** (`lib/import/*`) | Adicionar OFX/PDF é "um módulo novo por formato", sem tocar no resto. Já testados com export real do Nubank. |
| **Dedupe puro e testado nas bordas** (`lib/import/dedupe.ts`) | Vira o `DuplicateDetectionService` **sem reescrever** — só muda de pasta. |
| **Persistência atômica e idempotente** (`lib/db/imports.ts`) | `confirmImport` usa `updateMany … where: { status: AGUARDANDO_REVISAO }` para ser idempotente. É exatamente o que se espera de um `TransactionPersistenceService` robusto. Não mexer. |
| **`matchRule`: "padrão mais longo vence" + filtro por `tipo`** | Evita expor ordenação manual de regras na UI; impede pendurar categoria de despesa numa receita. Vira o `UserRuleProvider` quase sem mudança. |
| **Resultado tipado `{ ok: false, error }` em vez de exceção** | Padrão consistente em toda a base. O pipeline novo segue igual. |
| **Cultura de spec-por-sub-projeto + testes densos em regra financeira** | Mantida como processo: cada fase do roadmap tem spec e plano. |

### 2.5 Pontos fracos

Cada item traz: **por que é um problema**, **qual o impacto no futuro**, **qual a alternativa**.

#### P1 — O pipeline é implícito num Route Handler

- **Problema:** as etapas de ingestão estão encadeadas em ~190 linhas de `route.ts`, acopladas ao ciclo de request. Não há um ponto onde se leia "estes são os passos da ingestão, nesta ordem".
- **Impacto futuro:** Open Finance precisa rodar o **mesmo** pipeline fora de uma requisição HTTP (worker/cron). Hoje isso obrigaria a copiar a lógica ou extraí-la às pressas sob pressão de prazo. Todo passo novo de enriquecimento força editar o handler. Testar o fluxo ponta a ponta exige subir HTTP.
- **Alternativa:** extrair `runIngestionPipeline(linhas, contexto, portas) → ResultadoIngestao` em `lib/ingest/`. Puro em relação a I/O — as dependências de banco entram como *portas* (funções passadas pelo chamador). O Route Handler vira um adaptador fino: lê o `multipart/form-data`, monta o contexto, chama o pipeline, responde.

#### P2 — Não há identidade de merchant; o enriquecimento casa string crua

- **Problema:** `matchRule` casa contra a `descricao` livre. O mesmo estabelecimento aparece como `"PAG*IFOOD"`, `"IFD*IFOOD RIO DE JAN"`, `"iFood *restaurante"`. Para o motor, são três coisas diferentes. Não há onde guardar "o que já se sabe sobre o iFood".
- **Impacto futuro:** o objetivo 2 (custo de IA cai com o tempo) é **impossível** sem uma chave estável para cachear conhecimento. Qualquer LLM futuro reclassificaria a mesma loja a cada importação. As regras do usuário viram uma coleção crescente de padrões frágeis, um por variação de texto.
- **Alternativa:** o `NormalizationService` deriva um `merchantKey` canônico da descrição (remove prefixo de adquirente, dígitos, cidade/UF, faz lowercase, colapsa espaços). O `MerchantResolverService` faz `findOrCreate` de `Merchant` por `merchantKey` — mesmo padrão de `findOrCreateInstallment`, que já existe e já lida com a corrida do `findFirst`+`create`. `MerchantKnowledge` guarda a classificação consolidada e a proveniência (qual provider decidiu, com que confiança, quando).

#### P3 — Classificação e enriquecimento estão fundidos, e há um só provider

- **Problema:** "achar a categoria" hoje é só `matchRuleDoTipo`. Não há como inserir "primeiro tenta regra de sistema, depois regra do usuário, depois base de conhecimento, depois modelo" sem um `if/else` crescente dentro do handler.
- **Impacto futuro:** cada mecanismo novo (KB, modelo local, Claude) seria um ramo no handler. A ordem de prioridade ficaria implícita no código. Telemetria de "quem acertou o quê" — necessária para decidir quando ligar o LLM e medir se o custo está caindo — seria impossível.
- **Alternativa:** `EnrichmentOrchestrator` sobre uma interface `EnrichmentProvider` comum. O orquestrador percorre a cadeia por prioridade, para no primeiro resultado acima de um limiar de confiança, e registra a proveniência. Providers determinísticos primeiro (custo zero); modelo só quando os baratos falham — é isso que faz o custo cair. O orquestrador **não conhece o interior de nenhum provider**.

#### P4 — Síncrono não escala para Open Finance, e a fronteira do assíncrono não está desenhada

- **Problema:** a spec da Importação diz que a migração para assíncrono seria "localizada no Route Handler" — mas hoje o handler **é** o pipeline. "Localizada" só é verdade depois de P1 resolvido.
- **Impacto futuro:** Open Finance traz sync periódico de milhares de linhas, re-entrante (o mesmo período volta a cada sincronização). Sem um job com idempotência por `(fonte, contaExterna, período)` e sem chave de dedupe estável, cada sync duplica lançamentos ou estoura o timeout da requisição.
- **Alternativa:** depois de P1, introduzir `IngestionJob` (entidade) + um runner que chama o **mesmo** `runIngestionPipeline`. A fila começa como tabela + cron (sem broker) e vira fila de verdade quando o volume pedir — com gatilho objetivo escrito neste documento.

#### P5 — `findOrCreateInstallment` roda fora da transação atômica

- **Problema:** já documentado como limitação aceita no próprio `route.ts`: o `findOrCreate` do `Installment` acontece antes do `$transaction` de `createImportComLinhas`.
- **Impacto futuro:** um `Installment` órfão pode persistir se a gravação do import falhar logo depois. Impacto baixo — `listInstallments` já filtra parcelamentos sem transação confirmada, e a próxima importação reaproveita o registro.
- **Alternativa:** quando o pipeline for extraído (Fase 0/1), mover o `findOrCreate` para dentro da mesma `$transaction`, ou torná-lo idempotente com constraint única na chave de agrupamento (`creditCardId + descrição limpa + total de parcelas`). Prioridade baixa; anexar à fase que já tocar nessa área.

#### P6 — `configuracoes/copiloto` e `configuracoes/importacoes` são `BlocoFuturo`

- **Problema:** "categorizar automaticamente após importar (sem passar pela revisão)" e "tom de comunicação do copiloto" estão renderizados como placeholder desabilitado.
- **Impacto futuro:** nenhum impacto técnico agora. Fica registrado porque "auto-categorizar sem revisão" só é seguro **depois** que a proveniência e a confiança do enriquecimento existirem (Fase 2/3) — é uma consequência natural do roadmap, não um item solto. O "tom do copiloto" pertence à Etapa 2 (IA conversacional).

---

## 3. Arquitetura-alvo

Evolução aditiva. `lib/import/` não muda. Nascem duas camadas novas, `lib/ingest/` (orquestração pura de estágios) e `lib/enrichment/` (providers), e três entidades no schema.

### 3.1 Estrutura de pastas

```
lib/import/                 PARSE — inalterado. Um módulo por formato.
  nubankExtrato.ts  nubankFatura.ts  (futuro) ofx.ts  pdf.ts
  → todo parser devolve ResultadoParse { ok, linhas: LinhaImportada[], malformadas }

lib/ingest/                 NOVO — o pipeline como unidade nomeada
  pipeline.ts              runIngestionPipeline(linhas, contexto, portas) → ResultadoIngestao
  normalization.ts         normalizeDescription(desc) → { merchantKey, descricaoLimpa, rotuloParcela }
  validation.ts            validateLinha(linha) → Ok | Rejeitada(motivo)   (consolida a validação hoje dispersa — ver §2.2)
  dedupe.ts                movido de lib/import/ — mesmo código, mesmos testes
  types.ts                 LinhaNormalizada, LinhaEnriquecida, ResultadoIngestao, Porta

lib/enrichment/            NOVO — a "IA de processamento"
  types.ts                EnrichmentProvider, Enriquecimento, ContextoEnriquecimento
  orchestrator.ts         resolveEnrichment(merchant, contexto, providers) → Enriquecimento
  providers/
    ruleProvider.ts             regras de sistema (seed) — merchants BR óbvios
    userRuleProvider.ts         adapta matchRule / CategoryRule já existentes
    knowledgeBaseProvider.ts    consulta MerchantKnowledge
    (futuro) localModelProvider.ts  claudeProvider.ts  externalProvider.ts

lib/db/
  imports.ts              inalterado (createImportComLinhas, confirmImport, deleteImportRow)
  merchants.ts           NOVO — findOrCreateMerchant, getMerchantKnowledge, upsertMerchantKnowledge
  ingestionJobs.ts       NOVO (Fase 4) — enqueue, claim, complete, fail
```

### 3.2 Contrato do pipeline

```ts
// lib/ingest/types.ts

/** Funções de I/O injetadas pelo chamador — mantém o pipeline puro. */
type Porta = {
  buscarExistentesNoPeriodo: (ctx: ContextoIngestao, de: Date, ate: Date) => Promise<TransacaoExistente[]>
  listSystemRules:  () => Promise<RegraSistema[]>
  listUserRules:    (userId: string) => Promise<RegraAplicavel[]>
  resolveMerchant:  (userId: string, merchantKey: string) => Promise<Merchant>
  getKnowledge:     (merchantId: string) => Promise<MerchantKnowledge | null>
}

type ContextoIngestao = {
  userId: string
  destino: DestinoImportacao      // { accountId } | { creditCardId }, o XOR que lib/db/imports.ts já modela
  fonte: 'upload' | 'open-finance'
  formato: string                 // 'csv' | 'ofx' | 'pdf' | 'open-finance'
}

type ResultadoIngestao = {
  linhasParaGravar: LinhaParaGravar[]   // mesmo tipo que createImportComLinhas já consome
  duplicadas: number
  rejeitadas: { descricao: string; motivo: string }[]
  proveniencia: Record<string, number>  // { 'user-rule': 12, 'knowledge-base': 30, 'sem-categoria': 4 }
}

async function runIngestionPipeline(
  linhas: LinhaImportada[],
  contexto: ContextoIngestao,
  portas: Porta,
): Promise<ResultadoIngestao>
```

**A persistência fica fora do pipeline.** Ele devolve `linhasParaGravar`; quem chamou — o Route Handler hoje, o job runner na Fase 4 — passa esse array para `createImportComLinhas`. Isso preserva a regra da Fundação: o pipeline é puro, `lib/db/` só é tocado pelo orquestrador externo.

### 3.3 Contrato de provider

```ts
// lib/enrichment/types.ts

interface EnrichmentProvider {
  nome: string          // 'system-rule' | 'user-rule' | 'knowledge-base' | 'local-model' | 'claude' | ...
  prioridade: number    // menor tenta primeiro
  resolver(merchant: Merchant, ctx: ContextoEnriquecimento): Promise<Enriquecimento | null>
}

type Enriquecimento = {
  categoryId: string | null
  confianca: number     // 0..1
  fonte: string         // = provider.nome, gravado como proveniência
  // espaço reservado para tags futuras sem quebrar o contrato:
  // recorrente?: boolean; assinatura?: boolean; essencial?: boolean
}

type ContextoEnriquecimento = {
  userId: string
  tipo: 'RECEITA' | 'DESPESA'   // o matchRuleDoTipo já usa isso
  descricaoLimpa: string
}
```

O `EnrichmentOrchestrator`:

1. Ordena os providers registrados por `prioridade`.
2. Chama `resolver` de cada um até o primeiro devolver não-nulo com `confianca >= LIMIAR` (valor fixado na Fase 2).
3. Grava a `fonte` na proveniência do resultado.
4. Se nenhum resolver, a linha nasce sem categoria (comportamento de hoje) e a proveniência registra `'sem-categoria'`.

Adicionar um `ClaudeProvider` depois é: um arquivo novo em `providers/` + uma entrada no registro de providers. **Nada no pipeline muda.** Nenhum outro módulo da aplicação importa `claudeProvider` — só o registro conhece a lista concreta. É o objetivo 1 (IA como detalhe de implementação) garantido pela estrutura, não pela disciplina.

### 3.4 Ordem de prioridade dos providers

Do mais barato e mais confiável para o mais caro:

```
system-rule       (seed, custo zero, cobre merchants BR óbvios)
  ↓
user-rule         (CategoryRule do usuário — intenção explícita dele)
  ↓
knowledge-base    (MerchantKnowledge — o que já foi aprendido, inclusive correções do usuário)
  ↓
local-model       (FUTURO — embeddings/modelo local, sem dado saindo da máquina)
  ↓
claude            (FUTURO — último recurso, resultado sempre cacheado em MerchantKnowledge)
  ↓
external          (FUTURO — enriquecimento de terceiros, se algum dia fizer sentido)
```

`user-rule` acima de `knowledge-base` porque uma regra que o usuário escreveu à mão é uma instrução dele, e deve vencer o que a máquina inferiu. `knowledge-base` acima do modelo porque uma correção que o usuário fez numa revisão anterior (gravada como conhecimento com `revisadoPeloUsuario: true`) é mais confiável que qualquer inferência nova.

### 3.5 Schema — migração aditiva

```prisma
model Merchant {
  id           String   @id @default(cuid())
  userId       String   // por-usuário desde o início, como toda entidade de domínio (Fundação §5)
  merchantKey  String   // canônico, derivado da descrição pelo NormalizationService
  nomeExibicao String   // a forma mais legível já vista para esse merchant
  criadoEm     DateTime @default(now())

  user      User               @relation(fields: [userId], references: [id], onDelete: Cascade)
  knowledge MerchantKnowledge?
  transactions Transaction[]

  @@unique([userId, merchantKey])
  @@index([userId])
}

model MerchantKnowledge {
  id                  String   @id @default(cuid())
  merchantId          String   @unique
  categoryId          String?
  confianca           Float
  fonte               String   // qual provider consolidou este conhecimento
  revisadoPeloUsuario Boolean  @default(false)
  atualizadoEm        DateTime @updatedAt

  merchant Merchant  @relation(fields: [merchantId], references: [id], onDelete: Cascade)
  category Category? @relation(fields: [categoryId], references: [id], onDelete: SetNull)
}

// Transaction ganha um campo opcional:
//   merchantId String?
//   merchant   Merchant? @relation(fields: [merchantId], references: [id], onDelete: SetNull)
// Back-fill preguiçoso: transações antigas ganham merchantId na próxima vez que
// forem recategorizadas ou quando um merchant novo casar a mesma descrição.

// IngestionJob entra só na Fase 4 (ver §4.4).
```

Nenhuma migração destrutiva. `Transaction.merchantId` nasce nulo e é preenchido ao longo do tempo. Se a canonicalização de `merchantKey` melhorar depois, é possível recomputar sem perder histórico (o `Merchant` antigo continua válido; merges ficam para quando doerem).

### 3.6 O loop de aprendizado

É o mecanismo concreto que faz o objetivo 2 (custo cai com o tempo) valer — **antes mesmo de existir qualquer LLM**:

1. Importação: `knowledgeBaseProvider` não conhece o merchant → cai para "sem categoria" → o usuário recategoriza na tela de revisão.
2. `recategorize` (em `lib/db/transactions.ts`, já usado pela revisão de importação e pela tela de Transações) passa a **também** chamar `upsertMerchantKnowledge(merchantId, { categoryId, fonte: 'user', confianca: 1, revisadoPeloUsuario: true })`.
3. Próxima importação do mesmo merchant: `knowledgeBaseProvider` resolve na hora, custo zero, sem tocar em regra nem modelo.

Cada correção do usuário é convertida em conhecimento reutilizável. Quanto mais o produto é usado, menos linhas chegam ao fim da cadeia — e menos, no futuro, chegam ao LLM.

---

## 4. Roadmap incremental

Cada fase é um sub-projeto: spec própria, plano próprio, implementação com testes. As fases são pequenas de propósito — nenhuma reescreve o que a anterior fez.

### Fase 0 — Extrair o pipeline, sem mudança de comportamento

**Entrega:** mover parse-orquestração / normalização / validação / dedupe / match para `lib/ingest/`. `route.ts` vira adaptador (`multipart` → `runIngestionPipeline` → resposta). `lib/import/dedupe.ts` → `lib/ingest/dedupe.ts`.
**Schema:** nenhuma mudança.
**UX:** nenhuma mudança.
**Testes:** todos os atuais continuam passando; novo teste de `runIngestionPipeline` exercitando o fluxo inteiro **sem HTTP**.
**Valor:** destrava P1, P3 e P4. É pré-requisito de todas as outras fases.
**Risco:** baixo — é refatoração pura, coberta por testes existentes.

### Fase 1 — `Merchant` + normalização + resolução

**Entrega:** migração aditiva (`Merchant`, `MerchantKnowledge`, `Transaction.merchantId?`). `normalizeDescription` em `lib/ingest/normalization.ts` com fixtures de descrições reais (Nubank extrato e fatura). `findOrCreateMerchant` em `lib/db/merchants.ts`, no padrão de `findOrCreateInstallment`. O pipeline passa a resolver um `Merchant` por linha. **Ainda um só provider** — o `userRuleProvider` adaptado do `matchRule` atual.
**Schema:** aditivo.
**Valor:** cria a chave estável que P2 exige. Sem ela, nada do resto se sustenta.
**Risco:** baixo-médio — a regra de canonicalização precisa de fixtures reais para não agrupar demais nem de menos.

### Fase 2 — `EnrichmentOrchestrator` + cadeia determinística

**Entrega:** interface `EnrichmentProvider` + `orchestrator.ts`. `matchRule` vira `userRuleProvider` (sem mudar a lógica). Novo `systemRuleProvider` alimentado por seed (merchants BR óbvios: iFood, Uber, streamings, supermercados grandes). Novo `knowledgeBaseProvider` lendo `MerchantKnowledge`. O `resumo` devolvido pelo upload e o registro do `Import` passam a carregar a proveniência (`{ 'system-rule': N, 'user-rule': N, 'knowledge-base': N, 'sem-categoria': N }`).
**Schema:** nenhuma mudança (proveniência cabe no resumo em memória; se o histórico precisar dela depois, aí sim um campo).
**Valor:** fecha o fluxo principal para extensão (objetivo 5). Adicionar mecanismo passa a ser "novo arquivo + entrada no registro".
**Risco:** baixo.

### Fase 3 — Loop de aprendizado

**Entrega:** `recategorize` passa a escrever `MerchantKnowledge` com `revisadoPeloUsuario: true` (ver §3.6). Vale para a recategorização na revisão de importação **e** na tela de Transações.
**Schema:** nenhuma mudança (as tabelas já existem desde a Fase 1).
**Valor:** é aqui que "o custo cai com o tempo" começa a valer de fato, mesmo sem LLM. Também é o pré-requisito honesto para "auto-categorizar sem revisão" (P6): só é seguro quando há confiança e proveniência.
**Risco:** baixo.

### Fase 4 — Processamento assíncrono + `IngestionJob`

**Entrega:** entidade `IngestionJob` (`fonte`, `destino`, `status`, `payloadRef`, `hashArquivo`, `criadoEm`, `iniciadoEm`, `concluidoEm`, `erro`). Runner que faz `claim` de um job e chama o **mesmo** `runIngestionPipeline`, depois `createImportComLinhas`. Idempotência por `(fonte, destino, intervalo de datas, hashArquivo)` — reprocessar um job não duplica lançamento. Upload grande passa por aqui; a resposta do upload vira "job enfileirado" + polling na tela de importação. Open Finance, quando entrar, é só mais uma `fonte`.
**Fila:** tabela + cron primeiro. Sem broker.
**Gatilho para trocar por fila de verdade (broker):** qualquer um de — p95 de tempo de processamento de job acima de ~30 s; mais de ~5 jobs/min sustentados; necessidade de retry com backoff exponencial que a tabela+cron não dê conta.
**Schema:** aditivo (`IngestionJob`).
**Valor:** atende o objetivo 6 (milhares de transações, lote).
**Risco:** médio — re-entrância e estados de job precisam de cuidado e de teste de integração.

### Fase 5 — `LocalModelProvider` / `ClaudeProvider`

**Fora do escopo deste documento.** Recebe spec própria quando fizer sentido.

**Gatilho para abrir a spec:** a telemetria de proveniência das Fases 2–4 mostrar que a fatia `'sem-categoria'` continua alta (ex.: acima de 15–20% das linhas importadas) depois que o loop de aprendizado estabilizou. Antes disso, ligar LLM é resolver um problema que os providers determinísticos ainda estão resolvendo.

**Restrições que a spec vai herdar deste documento:**
- LLM é o **último** elo da cadeia (`prioridade` mais alta), só chamado quando todos os baratos falharam.
- Todo resultado de LLM é **obrigatoriamente** persistido em `MerchantKnowledge` — a segunda ocorrência do mesmo merchant nunca chama o modelo de novo.
- Orçamento explícito (teto de chamadas por importação / por período).
- Nenhum módulo da aplicação, fora do registro de providers, sabe qual modelo é usado. Trocar Claude por modelo local é trocar uma entrada no registro.
- `local-model` antes de `claude` na prioridade: se um modelo local resolver, não há dado saindo da máquina nem custo por chamada.

### Dependências

```
Fase 0 ─→ Fase 1 ─→ Fase 2 ─┬─→ Fase 3
                            ├─→ Fase 4
                            └─→ Fase 5   (só abre pelo gatilho de telemetria)
```

Fases 3, 4 e 5 dependem só da Fase 2 e podem correr em paralelo. A Fase 3 (loop de aprendizado) não é pré-requisito da Fase 4 (assíncrono), mas quanto antes ela entrar, menos linhas o processamento em lote deixa sem categoria.

---

## 5. Etapa 2 — IA de processamento × IA conversacional

O produto terá dois usos de IA com naturezas opostas. Este documento fixa a fronteira entre eles para que não se misturem.

| | **IA de processamento** (este documento) | **IA conversacional** ("Copiloto Financeiro", futuro) |
|---|---|---|
| Onde vive | `lib/enrichment/` (providers) + `lib/ingest/` (orquestração) | Camada nova futura, ex. `lib/assistant/` |
| Gatilho | Evento de ingestão. Roda em background; o usuário não percebe | Pergunta do usuário. Roda em foreground, síncrono com a conversa |
| Entrada | Um `Merchant` + contexto da transação | Linguagem natural + estado financeiro agregado do usuário |
| Saída | `Enriquecimento` estruturado (categoria, confiança, e futuras tags) | Texto e, no futuro, ações sugeridas |
| Efeito no estado | **Escreve** `MerchantKnowledge` (aprende) | **Só lê.** Nunca escreve dado financeiro |
| Custo ao longo do tempo | Tende a zero (cache + aprendizado) | Por interação; cacheável por (pergunta + período) |
| Já existe no projeto? | Não. Hoje é `CategoryRule` + `matchRule` | Não como conversa. `lib/copilot/` são os **insights determinísticos** (Norte), não um chat |

### Ponto de acoplamento — único e seguro

As duas camadas **leem os mesmos dados derivados** de `lib/finance/` e `lib/copilot/`. A conversacional **consome o que a de processamento produziu** — categorias confiáveis melhoram toda resposta sobre "onde estou gastando mais". Mas **nenhuma importa a outra**: `lib/assistant/` não conhece `lib/enrichment/`, e vice-versa. O contrato entre elas é o banco de dados já categorizado.

`lib/copilot/` (os insights determinísticos de hoje) permanece como a **fonte factual** que um futuro `lib/assistant/` verbaliza. É exatamente o que a Decisão 1 do spec do Norte antecipou: "quando isso apertar, a estrutura aceita um redator por cima sem mudar as regras — elas continuam achando os fatos". O `lib/assistant/` é esse redator; `lib/copilot/` continua achando os fatos.

### Fora do escopo deste documento

O desenho interno do copiloto conversacional (gestão de contexto, ferramentas que ele pode chamar, memória de conversa, custo por sessão) é um sub-projeto próprio, com sua própria Architecture Review, quando o produto chegar lá.

---

## 6. Resumo das recomendações

| # | Recomendação | Ação |
|---|---|---|
| 1 | Parsers, dedupe, persistência atômica, `matchRule` | **Manter.** Já atendem a arquitetura-alvo; entram nas camadas novas sem reescrita |
| 2 | Pipeline implícito no Route Handler (P1) | Extrair `runIngestionPipeline` para `lib/ingest/` — Fase 0 |
| 3 | Ausência de identidade de merchant (P2) | `Merchant` + `MerchantKnowledge` + `normalizeDescription` — Fase 1 |
| 4 | Provider único, classificação fundida (P3) | `EnrichmentOrchestrator` + interface `EnrichmentProvider` + cadeia determinística — Fase 2 |
| 5 | Custo de IA não decresce | Loop de aprendizado: `recategorize` escreve `MerchantKnowledge` — Fase 3 |
| 6 | Síncrono não escala (P4) | `IngestionJob` + runner sobre o mesmo pipeline; tabela+cron antes de broker — Fase 4 |
| 7 | LLM | Não agora. Abstração pronta nas Fases 1–2; spec própria pelo gatilho de telemetria — Fase 5 |
| 8 | `findOrCreateInstallment` fora da transação (P5) | Anexar à fase que tocar nessa área; prioridade baixa |
| 9 | Fronteira processamento × conversacional | Registrada na §5; `lib/enrichment/` escreve, `lib/assistant/` (futuro) só lê |

---

## 7. Fonte de verdade

- Arquitetura em camadas, modelo de dados, regras de fronteira: `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md`.
- Fluxo de importação atual: `docs/superpowers/specs/2026-07-26-importacao-design.md`.
- "IA como regra determinística" e o padrão "redator por cima dos fatos": `docs/superpowers/specs/2026-08-03-norte-insights-design.md`.
- Código de referência do fluxo atual: `app/api/importacoes/upload/route.ts`, `lib/import/`, `lib/db/imports.ts`, `lib/db/transactions.ts`.
