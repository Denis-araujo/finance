# Pipeline de ingestão — Fase 1: `Merchant` + normalização + resolução

**Data:** 2026-12-21
**Status:** Em revisão (design)
**Roadmap de origem:** `docs/superpowers/specs/2026-09-09-pipeline-enriquecimento-design.md` §4, Fase 1.
**Pré-requisito:** Fase 0 (mergeada na `main` em `77561e8`) — `runIngestionPipeline` em `lib/ingest/pipeline.ts`, com I/O entrando por `Porta`.

---

## 1. Intenção

Hoje o app só enxerga o texto cru de cada linha importada. O mesmo estabelecimento chega como `PAG*IFOOD`, `IFD*IFOOD RIO DE JAN`, `iFood *restaurante` — três coisas diferentes para o motor. Não há onde pendurar "o que já se sabe sobre o iFood".

A Fase 1 cria essa identidade: uma entidade `Merchant` por usuário, com uma chave canônica (`merchantKey`) derivada da descrição. Toda linha importada passa a apontar para o seu `Merchant`.

**O usuário não vê nada mudar nesta fase.** O valor aparece nas fases seguintes: a Fase 2 consulta conhecimento por merchant, e a Fase 3 grava as correções do usuário por merchant — é a chave estável que faz "corrigiu uma vez, nunca mais precisa" funcionar (P2 da review).

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- Migração aditiva: modelo `Merchant` + campo opcional `Transaction.merchantId`.
- Função pura `normalizeMerchantKey(descricao)` em `lib/ingest/normalization.ts`.
- `findOrCreateMerchant` em `lib/db/merchants.ts`, seguro sob concorrência.
- `runIngestionPipeline` resolve um `Merchant` por linha nova e devolve `merchantId` em `LinhaParaGravar`; `createImportComLinhas` grava o campo.

**Não-objetivos (ficam para depois, de propósito)**
- `MerchantKnowledge` — entra na **Fase 2**, junto com o `knowledgeBaseProvider`, que é o primeiro código a lê-lo. (Desvio consciente do roadmap, que o colocava aqui: criar uma tabela que nada lê nem escreve é custo sem valor.)
- `userRuleProvider` / qualquer mudança em como a categoria é escolhida — **Fase 2**. O pipeline continua chamando `matchRuleDoTipo(linha.descricao, …)` exatamente como hoje. (O roadmap mencionava o provider nas Fases 1 e 2; fica só na 2.)
- Back-fill de transações antigas, de transações manuais e de transações criadas fora da importação. `merchantId` nasce nulo nelas e continua nulo nesta fase.
- Qualquer UI: o merchant não aparece em tela nenhuma.
- Merge/split de merchants, edição de `nomeExibicao`.
- Fixtures com descrições reais do Nubank (ver §6, pendência registrada).

**Anti-objetivos — falharia mesmo "funcionando" se:**
- **Juntar estabelecimentos diferentes na mesma chave** (ex.: `uber` e `uber eats`). Na Fase 3 isso espalharia uma categoria errada para tudo que caiu junto, e separar depois exige reclassificar histórico. Na dúvida, a normalização **não junta**.
- Mudar qualquer comportamento visível: dedupe, categorização, parcelamento, resumo do upload, telas.
- Fazer a importação falhar por causa do **conteúdo** de uma descrição. Linha sem chave possível segue com `merchantId: null`. (Erro de infraestrutura na porta — banco fora, timeout — é outra coisa: propaga, ver §5.4.)

## 3. Restrições herdadas (não renegociar)

- `lib/ingest/` é puro: não importa Prisma nem React. Banco entra pela `Porta`. (Fundação §4/§6, Fase 0)
- `lib/db/` é o único lugar que fala com o banco.
- Toda entidade de domínio é por usuário, com `onDelete: Cascade` a partir de `User`. (Fundação §5)
- Migração estritamente aditiva — nenhuma coluna existente muda.
- A chave de dedupe (`destino + data + valor + descricao`) **não muda**. Merchant não entra no dedupe.
- Texto de usuário em português; identificadores em inglês ou no padrão já usado no arquivo vizinho.

## 4. Abordagens consideradas para a normalização

| | Abordagem | Trade-off |
|---|---|---|
| **A** ✅ | **Lista conservadora de regras**: remove só o que com certeza não identifica a loja (prefixos de adquirente conhecidos, números soltos, cidade/UF no fim, acentos, caixa, pontuação), mantém o resto. | Junta as variações óbvias; mantém separado o que for ambíguo. Erra para o lado de criar merchants a mais — erro barato e reversível. |
| B | Descrição quase crua (só caixa e espaços). | Nunca junta errado, mas quase nunca junta nada — a Fase 3 perde a maior parte do ganho. |
| C | Só a primeira palavra significativa. | Junta muito, mas cai exatamente no anti-objetivo (`uber` = `uber eats`). |

**Escolhida: A** (decisão do usuário, 2026-12-21). Sem fixtures reais (§6), as regras são escritas a partir do formato conhecido publicamente do Nubank, e **cada regra só entra se for segura sem ver dado real**.

## 5. Design

### 5.1 Schema (migração aditiva)

```prisma
model Merchant {
  id           String   @id @default(cuid())
  userId       String
  merchantKey  String   // saída de normalizeMerchantKey
  nomeExibicao String   // descrição (pós-limpeza de parcela) da primeira linha que criou o merchant
  criadoEm     DateTime @default(now())

  user         User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  transactions Transaction[]

  @@unique([userId, merchantKey])
}

// Transaction ganha:
//   merchantId String?
//   merchant   Merchant? @relation(fields: [merchantId], references: [id], onDelete: SetNull)
//   @@index([merchantId])

// User ganha: merchants Merchant[]
```

- `@@unique([userId, merchantKey])` já cobre o índice por `userId` (prefixo); não precisa de `@@index([userId])` separado.
- `onDelete: SetNull` em `Transaction.merchant`: apagar um merchant (futuro merge) nunca apaga transação.
- `nomeExibicao` não é atualizado depois da criação nesta fase.

### 5.2 `normalizeMerchantKey` — `lib/ingest/normalization.ts`

```ts
/** Chave canônica do estabelecimento, ou null quando a descrição não tem nada que identifique um. */
export function normalizeMerchantKey(descricao: string): string | null
```

Pura, determinística, sem I/O. Recebe a descrição **já sem o sufixo de parcela** (o pipeline aplica `parseInstallmentLabel` antes, como hoje). Passos, nesta ordem:

1. **Remover prefixo de operação do extrato de conta** — só os conhecidos, ancorados no início, seguidos de ` - `: `Compra no débito - `, `Compra no crédito - `, `Pagamento efetuado - `, `Pagamento de boleto efetuado - `, `Transferência enviada pelo Pix - `, `Transferência recebida pelo Pix - `, `Transferência Recebida - `, `Transferência enviada - `. Lista fechada em constante; o que não está nela não é removido.
2. **Em Pix/transferência**, depois do passo 1, manter só o primeiro segmento antes de ` - ` (o nome da contraparte), descartando CPF/CNPJ mascarado, banco, agência e conta. Só aplica quando o passo 1 removeu um prefixo de Pix/transferência.
3. **Remover prefixo de adquirente/subadquirente** ancorado no início: **exatamente** estes tokens, com ou sem espaço antes do `*`: `PAG*`, `IFD*`, `MP*`, `PG*`, `PP*`, `EC*`, `SUMUP*`, `MERCADOPAGO*`. Lista fechada em constante; **não** acrescentar outros (PicPay, PagSeguro, Stone, Cielo, `DL*`…) sem export real que mostre o formato — um token a mais que seja parte do nome de uma loja junta estabelecimentos diferentes (anti-objetivo). Ampliar a lista é parte da calibração do §6.
   - Cuidado com o caso `IFD*IFOOD` → `IFOOD`, mas `IFOOD *RESTAURANTE X` mantém `IFOOD RESTAURANTE X` (o `*` no meio não é prefixo de adquirente — vira separador no passo 6).
4. **Remover sufixo de cidade/UF** só no formato inequívoco: ` <UF>` no fim, onde `<UF>` é uma das 27 siglas, precedida de espaço. **Não** remover cidade por extenso nem cidade truncada (`RIO DE JAN`) — sem dado real, não há como distinguir de parte do nome da loja. Fica como pendência §6.
5. **Remover acentos** (NFD + remover marcas combinantes), **lowercase**.
6. **Trocar tudo que não for letra ou dígito por espaço**, colapsar espaços, `trim`.
7. **Remover número de pedido/terminal**: só o token que é todo de dígitos, tem **4 ou mais dígitos** e vem **depois** de ao menos um token com letra (ex.: `Supermercado 0423` → `supermercado`). Números curtos ou no início identificam o estabelecimento e ficam (`99 POP`, `BAR 28`, `Posto 7`, `1001 Noites`); dígitos colados em letras também ficam (`99food`, `7eleven`).
8. Se o resultado for vazio **ou não tiver nenhuma letra** → `null` (`12345` e `99` sozinhos dão `null`).

Exemplos que **devem** valer (vão para `normalization.test.ts`):

| Entrada | Saída |
|---|---|
| `IFD*IFOOD` | `ifood` |
| `PAG*IFOOD` | `ifood` |
| `Compra no débito - IFD*IFOOD` | `ifood` |
| `UBER EATS` | `uber eats` |
| `UBER *TRIP` | `uber trip` |
| `Uber` | `uber` |
| `Padaria São José SP` | `padaria sao jose` |
| `Transferência enviada pelo Pix - Fulano de Tal - •••.123.456-•• - BANCO X (0001) Agência: 1 Conta: 2-3` | `fulano de tal` |
| `NETFLIX.COM` | `netflix com` |
| `Supermercado 0423` | `supermercado` |
| `99 POP` | `99 pop` |
| `99 TAXI` | `99 taxi` |
| `1001 Noites` | `1001 noites` |
| `Posto 7 SP` | `posto 7` |
| `Pedido 123 Loja` | `pedido 123 loja` |
| `***` | `null` |
| `12345` | `null` |
| `99` | `null` |

Exemplos que **não** podem juntar (testes de anti-objetivo): `uber` ≠ `uber eats`; `ifood` ≠ `ifood mercado`; `BAR 28` ≠ `BAR 34`.

Os formatos acima são os **presumidos** do Nubank, sem export real para confirmar. Cada caso de teste com formato presumido leva o comentário `// formato presumido — confirmar com export real (ver spec Fase 1 §6)`.

### 5.3 `findOrCreateMerchant` — `lib/db/merchants.ts`

```ts
export async function findOrCreateMerchant(input: {
  userId: string
  merchantKey: string
  nomeExibicao: string
}): Promise<string>  // merchant.id
```

- Usa a constraint `@@unique([userId, merchantKey])` para ser **atômica**: `upsert` com `update: {}`; se ainda assim vier `P2002` (corrida entre duas importações simultâneas), refaz um `findUnique` e devolve o id. Diferente de `findOrCreateInstallment`, aqui existe constraint, então não há corrida residual.
- Não atualiza `nomeExibicao` de merchant existente.

### 5.4 Pipeline

`lib/ingest/types.ts`:
- `Porta` ganha `findOrCreateMerchant: (input: { userId; merchantKey; nomeExibicao }) => Promise<string>`.
- `LinhaParaGravar` ganha `merchantId?: string | null`.

`lib/ingest/pipeline.ts`, no loop sobre `novas` (depois do dedupe, para não criar merchant de linha descartada):
1. `merchantKey = normalizeMerchantKey(linha.descricao)`.
2. `null` → `merchantId: null`, sem chamar a porta.
3. Senão, resolve via porta **uma vez por `merchantKey` por execução** (cache `Map<merchantKey, merchantId>` local à chamada): um arquivo com 40 linhas de iFood faz uma chamada, não 40. Sequencial, como o loop atual.
4. A categorização continua `matchRuleDoTipo(linha.descricao, linha.tipo, regras)` — inalterada.
5. **Erro da porta propaga**, sem `try/catch`, igual às outras portas e ao contrato já documentado em `runIngestionPipeline`. Se o banco falhou ao resolver merchant, a gravação do import logo depois falharia do mesmo jeito; engolir o erro só esconderia a falha e gravaria linhas sem merchant em silêncio. O upload responde erro como hoje responde para qualquer falha de porta.

`ResultadoIngestao` não muda (nada de proveniência nesta fase).

### 5.5 Adaptador e persistência

- `app/api/importacoes/upload/route.ts`: adiciona `findOrCreateMerchant` ao objeto `portas`. Nada mais.
- `lib/db/imports.ts` → `createImportComLinhas`: grava `merchantId: linha.merchantId ?? null` no `createMany`, igual ao `installmentId`.
- **Limitação aceita** (mesma natureza de P5): o merchant é criado antes da `$transaction` do import. Se a gravação do import falhar, ou o lote for excluído na revisão, o merchant fica sem transação. É invisível (nenhuma tela lista merchants) e a próxima importação reaproveita o registro. Não vale a complexidade de mover para dentro da transação agora.

### 5.6 Exportação de dados

`lib/db/userData.ts` → `exportUserData` é o "despejo completo do domínio". Passa a incluir `merchants` (`id`, `merchantKey`, `nomeExibicao`, `criadoEm`) e `merchantId` em cada transação. Mantém a promessa da tela de Configurações de que a exportação traz tudo. Exclusão de conta já cobre merchants via `Cascade`.

## 6. Pendência registrada — fixtures reais

Não há export real do Nubank no projeto, e o banco local não tem transações importadas (verificado em 2026-12-21). O roadmap exigia fixtures reais nesta fase; o usuário decidiu seguir sem elas e tratar depois.

Quando houver arquivos reais:
1. Gerar uma versão anonimizada (nomes de pessoa em Pix e documentos trocados por fictícios; estabelecimentos comerciais mantidos) e commitá-la como fixture de `normalization.test.ts`.
2. Confirmar ou corrigir cada caso marcado `formato presumido`.
3. Avaliar cidade truncada no fim (`RIO DE JAN`, `SAO PAULO BR`) — hoje deliberadamente não tratada.
4. Conferir o limite de 4 dígitos do passo 7 de §5.2 contra números reais de pedido/terminal (há números de pedido com menos de 4 dígitos? estabelecimentos com número de 4+ dígitos no nome?).
5. A remoção de UF pode comer um sobrenome abreviado em nome de contraparte Pix (ex.: `Maria Ap` → `maria`). Desprezível hoje, mas vale checar com dado real.

**Mudar a normalização depois muda chaves.** Linhas novas passam a criar/achar merchants com a chave nova; merchants antigos continuam válidos e ligados às suas transações. Isso é aceitável enquanto nada consome merchant (antes da Fase 3). **Por isso a calibração com dado real deve acontecer antes da Fase 3 entrar** — depois dela, chave mudando significa conhecimento aprendido ficando para trás.

## 7. Testes

- `lib/ingest/normalization.test.ts` — unitário, a tabela de §5.2 + anti-objetivos + `null`.
- `lib/ingest/pipeline.test.ts` — com `fakePortas`: linha nova recebe `merchantId`; duas linhas com a mesma chave chamam a porta uma vez; linha com chave `null` sai com `merchantId: null` sem chamar a porta; linha duplicada não chama a porta; parcela usa a descrição limpa para a chave; categoria continua igual à de hoje.
- `lib/db/merchants.test.ts` — integração: cria; chamada repetida devolve o mesmo id; usuários diferentes com a mesma chave geram merchants diferentes; duas chamadas em `Promise.all` com a mesma chave devolvem o mesmo id e criam um registro só.
- `lib/db/imports.test.ts` / `route.test.ts` — integração: transação importada sai gravada com `merchantId`.
- `lib/db/userData.test.ts` — exportação inclui merchants.
- Suíte inteira e E2E (`npm run test:e2e`) continuam passando sem alteração de spec E2E — é a prova de "nenhuma mudança visível".

## 8. Fica a critério de quem implementa

- Nomes internos de constantes e helpers em `normalization.ts`.
- Se o retry de `P2002` em `findOrCreateMerchant` é necessário na prática com o `upsert` do Prisma sobre a unique — desde que o teste de concorrência passe.
- Nome da migration.
- Como casar caixa/acento nos prefixos do passo 1 e nos sufixos de UF do passo 4 (o comportamento esperado é o da tabela de exemplos).
- Ajustar `fakePortas` e os mocks de `route.test.ts` ao novo campo obrigatório da `Porta`.
