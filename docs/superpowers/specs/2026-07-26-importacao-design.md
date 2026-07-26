# Importação (Sub-projeto 2) — Design

> Este documento cobre só o Sub-projeto 2 da decomposição definida em `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md` (seção 2). Stack, arquitetura em camadas e modelo de dados já foram decididos lá e não mudam aqui — este spec trata do que constrói em cima disso.

## 1. Contexto

O Sub-projeto 1 (Núcleo financeiro) entregou Contas e Transações: listar, filtrar, buscar, lançar manualmente e recategorizar. Este sub-projeto ataca o problema seguinte: **lançar transação a transação não escala.** O caminho real de popular o app é importar o extrato que o banco já exporta.

Duas coisas ficaram explicitamente adiadas para cá:

- **Regras automáticas de categorização** (`CategoryRule`). A aba "Regras automáticas" já existe no modal de Categorias, renderizada desabilitada com tooltip "Em breve" (`app/(app)/transacoes/CategoriasModal.tsx`). O Sub-projeto 1 decidiu adiar porque o caso de uso real — categorizar em massa — só aparece aqui.
- **O fluxo de importação em si**, descrito em alto nível na Fundação (seção 6): `upload → parse → pendente de revisão → regras → usuário revisa → confirmação atômica`.

O schema Prisma da Fundação já modela `Import` e `CategoryRule`, criados antecipadamente para evitar migration em cascata. **Nenhuma mudança de schema é necessária neste sub-projeto.**

## 2. Escopo

### Entra

| Item | Observação |
|---|---|
| Upload de CSV do Nubank — extrato de conta | Usuário escolhe a conta antes de enviar o arquivo |
| Upload de CSV do Nubank — fatura de cartão | Usuário escolhe o cartão antes de enviar o arquivo |
| Parsing com tolerância a linha malformada | Linha ruim é contada e ignorada; não derruba o arquivo inteiro |
| Detecção de duplicata | Linha já importada antes é pulada automaticamente |
| Aplicação de `CategoryRule` na importação | Cada linha nova nasce com categoria sugerida, quando alguma regra casa |
| Tela de revisão por importação | Recategorizar linha, excluir linha, confirmar o lote |
| Confirmação atômica | Todas as linhas restantes viram `CONFIRMADA` e o saldo da conta é ajustado numa única transação de banco |
| Histórico de importações | Lista de `Import` anteriores com status e contagens |
| Aba "Regras automáticas" | Habilita o que hoje está desabilitado: listar, criar, ativar/desativar, excluir regras |

### Fora de escopo (decidido com o usuário nesta sessão)

- **OFX.** A Fundação prevê "CSV/OFX", mas OFX é SGML/XML e exige um parser e um conjunto de fixtures próprios. Fica para uma iteração seguinte deste mesmo sub-projeto — a arquitetura (um módulo por formato em `lib/import/`) não muda para acomodá-lo.
- **CSV genérico com mapeamento de colunas pelo usuário.** Exigiria UI de mapeamento e lidar com toda a variação de separador decimal, formato de data e encoding entre bancos. O formato-alvo desta v1 é o do Nubank, que é o caso real.
- **PDF.** O campo `Import.formato` é string livre e aceita `"pdf"`, mas extrair transação de PDF é um problema de outra natureza (layout, OCR).
- **Rodar regras retroativamente** sobre transações já existentes. Regras se aplicam a linhas novas de importação apenas.
- **Sugerir criação de regra durante a revisão** ("categorizou manualmente → quer criar uma regra?"). Só a tela dedicada de gerenciamento nesta v1.
- **Editar descrição, valor ou data de uma linha importada.** Esses campos vêm do banco e são a fonte de verdade; se o parser errar, o bug é do parser. A linha pode ser excluída.
- **Processamento assíncrono** (fila/worker/polling). Ver seção 4.
- **Reconstruir transferências** a partir dos dois lados do lançamento. Ver seção 5.

### Premissa a validar

Os formatos de CSV documentados na seção 5 vêm do que se conhece do Nubank, **não de um arquivo real em mãos**. O usuário validará contra um export real durante a implementação. Se divergirem, o ajuste é localizado nos parsers de `lib/import/` e nas fixtures — nenhuma outra decisão deste spec depende disso.

## 3. Arquitetura

Segue a regra da Fundação: `lib/import/` é puro (não importa React nem Prisma), `lib/db/` é o único lugar que fala com o banco, Server Actions orquestram, e o Route Handler existe só porque upload de arquivo precisa ser HTTP de verdade.

```
lib/import/
  nubankExtrato.ts        parseNubankExtrato(csv) → { linhas, malformadas }
  nubankExtrato.test.ts
  nubankFatura.ts         parseNubankFatura(csv) → { linhas, malformadas }
  nubankFatura.test.ts
  categoryRules.ts        matchRule(descricao, regras) → categoryId | null
  categoryRules.test.ts

lib/db/
  imports.ts              createImport, getImport, deleteImportRow, confirmImport, listImports
  categoryRules.ts        listCategoryRules, createCategoryRule, toggleCategoryRule, deleteCategoryRule

app/api/importacoes/upload/
  route.ts                Route Handler: recebe arquivo + destino, parseia, deduplica, grava

app/(app)/importacoes/
  page.tsx                Server Component — escolher destino + upload, histórico
  UploadForm.tsx          Client Component — seleção de conta/cartão e envio do arquivo
  [id]/
    page.tsx              Server Component — carrega o import e suas linhas
    RevisaoImportacao.tsx Client Component — lista, recategorizar, excluir, confirmar
    actions.ts            Server Actions: recategorizarLinha, excluirLinha, confirmarImportacao

app/(app)/transacoes/
  CategoriasModal.tsx     habilita a aba hoje desabilitada
  RegrasTab.tsx           Client Component — CRUD de regras
  regrasActions.ts        Server Actions: criarRegra, alternarRegraAtiva, excluirRegra
```

As regras ficam em `transacoes/` e não em `importacoes/` porque é lá que o usuário já as encontra: a aba vive dentro do modal "Categorias e regras", ao lado das categorias que elas referenciam.

## 4. Decisão: processamento síncrono

O parse, a deduplicação e a gravação acontecem **dentro da própria requisição de upload**. Sem fila, sem worker, sem polling.

Justificativa: extratos pessoais têm centenas de linhas, não milhões. Uma fila adicionaria infraestrutura (broker, worker, estado intermediário na UI) sem um problema concreto que a justifique.

O status `PROCESSANDO` do schema continua útil: cobre o instante da requisição e transiciona para `AGUARDANDO_REVISAO` (sucesso) ou `FALHOU` (erro no parse ou na gravação). Nunca fica pendurado esperando um consumidor que não existe.

Se algum dia um arquivo grande o bastante estourar o timeout da requisição, a migração para processamento assíncrono é localizada no Route Handler — a interface de `lib/import/` e o modelo `Import` já acomodam isso.

## 5. Formato dos arquivos

**Extrato de conta** — colunas `Data,Valor,Identificador,Descrição`:
- `Data` em ISO `YYYY-MM-DD`
- `Valor` decimal com ponto, **com sinal**: negativo é saída (`DESPESA`), positivo é entrada (`RECEITA`)
- `Identificador` é o id interno do Nubank — ignorado (a chave de duplicata não depende dele, ver seção 7)
- `Descrição` é o texto livre usado pelo matching de regras

**Fatura de cartão** — colunas `date,title,amount`:
- `date` em ISO `YYYY-MM-DD`
- `amount` decimal com ponto, positivo é débito (`DESPESA`); negativo é estorno/pagamento, tratado como `RECEITA`
- `title` é a descrição

Encoding UTF-8 nos dois. `Transaction.valor` é sempre positivo em centavos — o sinal do CSV determina `tipo`, não o valor gravado, respeitando a decisão 1 da Fundação.

**Transferências não são reconstruídas.** A Fundação modela transferência como um par de transações unidas por `transferId` (decisão 5), mas um extrato traz apenas o lado que tocou aquela conta — a contraparte está no extrato do outro banco, que pode nem existir aqui. Toda linha importada vira `RECEITA` ou `DESPESA` conforme o sinal, e nunca `TRANSFERENCIA`. Parear as duas pontas exigiria casar lançamentos entre dois arquivos distintos, com risco de erro alto e sem UI que resolva o caso ambíguo. Consequência: uma transferência entre contas próprias infla receitas de um lado e despesas do outro. Fica registrado como limitação conhecida, a ser resolvida quando houver design para isso.

**Linha malformada** (campo faltando, data ou valor não parseável) é contada e ignorada. O resumo da importação informa quantas foram descartadas. Um arquivo cujo cabeçalho não corresponde a nenhum dos dois formatos é rejeitado inteiro, antes de criar qualquer `Import`.

## 6. Fluxo de dados

```
POST /api/importacoes/upload  { arquivo, tipoImportacao: 'extrato'|'fatura', accountId | creditCardId }
  → valida sessão e posse da conta/cartão
  → lê o arquivo como texto UTF-8
  → parseNubankExtrato | parseNubankFatura → { linhas, malformadas }
  → busca transações existentes do mesmo destino no intervalo de datas do arquivo
  → descarta linhas cuja chave de duplicata já existe
  → matchRule() por linha, sobre as CategoryRule ativas do usuário
  → numa única transação de banco: cria o Import + as Transaction
      (status PENDENTE_REVISAO, origem IMPORTADA, importId preenchido)
  → redireciona para /importacoes/[id]
```

Transações `PENDENTE_REVISAO` **não aparecem na tela de Transações** — vivem só na tela de revisão até serem confirmadas. Isso mantém "Transações" significando "o que já está confirmado" e evita misturar dois fluxos distintos (navegar/buscar vs. revisar em lote) na mesma tela. `listTransactions` passa a filtrar por `status: CONFIRMADA`.

**Revisão** (`/importacoes/[id]`): lista as linhas do import, agrupadas por data como na tela de Transações. Cada linha mostra data, descrição e valor (não editáveis) mais a categoria, editável, já preenchida quando uma regra casou. Ações por linha: recategorizar e excluir. Excluir é um delete simples — a linha nunca tocou `saldoAtual`.

**Confirmação** — numa única transação de banco:
1. Todas as `Transaction` restantes do import passam a `CONFIRMADA`
2. `Account.saldoAtual` é ajustado pela soma líquida das linhas de conta (mesma lógica de `createTransaction`: soma receita, subtrai despesa)
3. `Import.status` vira `CONCLUIDA`

Cartão não tem saldo — fatura é conceito do Sub-projeto 4 — então confirmar uma fatura não ajusta saldo nenhum.

## 7. Deduplicação

**Chave:** destino (`accountId` ou `creditCardId`) + `data` + `valor` + `descricao`.

Verificação em nível de aplicação: antes de inserir, o Route Handler carrega as transações existentes daquele destino no intervalo de datas do arquivo e compara em memória. Linhas já conhecidas são puladas silenciosamente e reportadas na contagem — não viram `Transaction` nem aparecem na revisão.

Não usa constraint única no banco. Uma constraint protegeria contra escrita concorrente, cenário que não existe aqui (um usuário, upload manual, um arquivo por vez). O `Identificador` do extrato não entra na chave porque a fatura não tem campo equivalente — usar uma chave diferente por formato criaria dois comportamentos de dedupe para explicar e testar.

**Consequência aceita:** duas compras genuinamente idênticas no mesmo dia (mesmo valor, mesma descrição, mesmo cartão) são indistinguíveis de uma duplicata, e a segunda é descartada. O usuário pode lançá-la manualmente. O erro oposto — duplicar silenciosamente o saldo — é bem pior.

### Significado dos contadores do `Import`

Os três campos que a Fundação criou recebem este significado, fixado aqui para não serem interpretados de dois jeitos:

| Campo | Significado |
|---|---|
| `totalLinhas` | Linhas de dados no arquivo, sem contar o cabeçalho |
| `totalImportadas` | Linhas que viraram `Transaction` |
| `totalRevisao` | Dessas, quantas ficaram **sem categoria** por nenhuma regra ter casado |

Duplicatas puladas e linhas malformadas aparecem no resumo devolvido logo após o upload, mas não têm campo próprio no `Import` — são deriváveis (`totalLinhas - totalImportadas` é a soma das duas) e não justificam migration de schema. Se o histórico precisar distingui-las depois, aí sim vale o campo.

## 8. Motor de regras

`matchRule(descricao, regras)` em `lib/import/categoryRules.ts`, função pura:

- Considera apenas regras com `ativa: true`
- Casa por **contém, sem diferenciar maiúsculas** — mesma semântica de `filterTransactions` no Sub-projeto 1
- Em conflito, **o padrão mais longo vence**: `"uber eats"` ganha de `"uber"` numa transação `"UBER EATS"`. Especificidade é intuitiva e não exige que o usuário ordene regras manualmente
- Sem match, retorna `null` e a linha nasce sem categoria, para o usuário resolver na revisão

**Tela de gerenciamento** (`RegrasTab.tsx`, substituindo a aba desabilitada): lista as regras com padrão, categoria (nome e cor), toggle ativa/inativa e excluir; mais um formulário "+ Nova regra" com campo de texto e seletor de categoria.

Validação nas Server Actions: `padraoDescricao` não vazio após `trim()`, e `categoryId` pertencente ao usuário — mesma checagem de posse já usada em `createTransaction` e `recategorize`.

Excluir uma `Category` remove suas regras em cascata (`onDelete: Cascade`, já no schema).

## 9. Tratamento de erros

Segue o padrão da Fundação: resultado tipado `{ ok: false, error }`, não exceção.

| Cenário | Tratamento |
|---|---|
| Arquivo vazio ou cabeçalho não reconhecido | Erro retornado; nenhum `Import` criado |
| Linha malformada em arquivo válido | Contada e ignorada; o resto importa normalmente |
| Conta/cartão não pertence ao usuário | Erro antes de qualquer parse |
| Falha inesperada no parse ou na gravação | `Import.status = FALHOU` e `Import.erro` preenchido; nenhuma `Transaction` órfã, porque tudo está na mesma transação de banco |
| Confirmar um import já concluído | Rejeitado — só `AGUARDANDO_REVISAO` pode ser confirmado |
| Confirmar um import sem linhas restantes | Marca `CONCLUIDA` sem ajustar saldo |

## 10. Estratégia de testes

| Alvo | Tipo | Cobertura |
|---|---|---|
| `lib/import/nubankExtrato.ts`, `nubankFatura.ts` | Unitário com fixtures | Linhas válidas, sinal determinando tipo, decimal, linha malformada, arquivo vazio, cabeçalho desconhecido |
| `lib/import/categoryRules.ts` | Unitário | Match simples, sem match, conflito resolvido por especificidade, regra inativa ignorada, case-insensitive |
| `lib/db/imports.ts` | Integração | Dedupe pula linha conhecida; `confirmImport` ajusta saldo corretamente; linha excluída não afeta saldo; atomicidade |
| Server Actions e Route Handler | Integração | Caminho feliz mais posse e validação |
| E2E (Playwright) | Seletivo | Upload → revisão → confirmação, ponta a ponta |

Mesmo critério da Fundação: sem meta numérica, mas toda regra financeira tem teste.

## 11. Critério de conclusão

- [ ] Upload de extrato do Nubank vinculado a uma conta cria linhas pendentes de revisão
- [ ] Upload de fatura do Nubank vinculado a um cartão cria linhas pendentes de revisão
- [ ] Linha malformada é ignorada e reportada, sem derrubar o arquivo
- [ ] Reimportar arquivo sobreposto pula as duplicatas e informa quantas
- [ ] Regras ativas pré-preenchem a categoria das linhas importadas, com o padrão mais específico vencendo
- [ ] Tela de revisão permite recategorizar e excluir linha
- [ ] Confirmar a importação grava tudo atomicamente e ajusta o saldo da conta
- [ ] Transações pendentes não aparecem na tela de Transações
- [ ] Aba "Regras automáticas" deixa de estar desabilitada e permite listar, criar, ativar/desativar e excluir
- [ ] Histórico de importações mostra status e contagens
- [ ] `npm run typecheck && npm test && npm run test:e2e` sem falhas

## 12. Fonte de verdade do design

`claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782`, arquivo `Dashboard v2.dc.html`, telas de Importações e o painel "Categorias e regras". Como no Sub-projeto 1, o mockup é referência visual e comportamental; o schema Prisma é a fonte de verdade dos nomes de campo.
