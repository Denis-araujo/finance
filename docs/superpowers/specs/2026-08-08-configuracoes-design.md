# Configurações — Design

> Spec da tela de Configurações do Echo. Não é um sub-projeto numerado: a Fundação decidiu que "configurações não é um sub-projeto isolado — cada área entrega suas próprias configurações junto com a funcionalidade". Sete sub-projetos depois, o que sobrou dessa regra é uma rota órfã. Stack, arquitetura em camadas e modelo de dados vêm de `docs/superpowers/specs/2026-07-25-echo-fundacao-design.md`.

## 1. Objetivo

`/configuracoes` é a última tela do produto que ainda é um `<EmConstrucao />`, e é alcançável por dois caminhos: o item fixo no rodapé da `Sidebar` e o "Configurações" do menu de usuário em `CabecalhoPagina`. O usuário chega nela de dois lugares e bate no vazio.

A regra da Fundação funcionou para o que cada área realmente entregou — limites por categoria vivem em `/metas`, categorias e regras automáticas vivem em `/transacoes`. Mas ela nunca teve dono para o que não pertence a área nenhuma: **corrigir o que o onboarding coletou, trocar a senha, exportar os próprios dados, apagar a conta.** Nada disso tem casa hoje. Esta tela é essa casa.

O segundo objetivo é fechar uma lacuna que o spec de Norte abriu explicitamente: ele empurrou as configurações do copiloto "para o sub-projeto dela", que não existia. Passa a existir — e a resposta, por ora, é que não há o que configurar (decisão 1).

## 2. Escopo

O design (`Dashboard v2`) desenha oito seções. Boa parte delas configura funcionalidade que este produto decidiu não ter. A seção 3 explica a regra que separa os casos; as três listas abaixo são o resultado dela.

### Entra

| Seção | O que faz | Origem do dado |
|---|---|---|
| **Perfil** | Edita nome, país, objetivo, recebe salário fixo, salário aproximado e dia de pagamento | `UserProfile` |
| **Aparência** | Escolhe tema claro ou escuro | `ThemeProvider` (localStorage) |
| **Segurança** | Altera a senha | `User.passwordHash` |
| **Privacidade e Dados** | Exporta todos os dados do usuário; exclui a conta | Domínio inteiro |
| **Importações** | Aponta para o histórico em `/importacoes` | — |

Entra também um ajuste fora da rota: **"Meu perfil"**, no menu de usuário de `CabecalhoPagina`, hoje desabilitado com tooltip "Em breve", passa a apontar para `/configuracoes/perfil`. Ganhou destino, sai do desabilitado.

### Renderizado desabilitado, com "em breve"

Mesmo padrão que o projeto já aplicou cinco vezes (`BudgetCard` no Sub-projeto 3; `EchoPanel`, `EchoInsightsPanel` e `EchoRecommendations` nos Sub-projetos 3, 4 e 5; os três blocos futuros de `/norte` no Sub-projeto 6):

- **Preferências do Copiloto** — tom de comunicação, insights proativos, briefing diário, alertas de assinatura ociosa. É a dívida que o spec de Norte mandou para cá; segue devendo, agora num lugar visível.
- **Notificações** — push, e-mail, vencimentos, relatório semanal.
- **Segurança**, parcialmente — autenticação em duas etapas, login biométrico e sessões ativas. O bloco de senha, ao lado, é real.
- **Importações**, parcialmente — categorizar automaticamente após importar, sem revisão manual. O link para o histórico, ao lado, é real.

### Fica de fora

**Contas e Integrações.** A seção existe no design com "Sincronizar agora", "Reconectar" e status de conexão, mas a Fundação descartou Open Finance: "fora de escopo. As telas existem no design, ficam inativas". Isso é decisão, não atraso — então não leva selo "em breve" (decisão 1). A seção permanece na navegação, com um bloco curto dizendo que as contas do Echo são cadastradas manualmente, e um link para `/contas`.

**Não aparecem em lugar nenhum da tela:** telefone, CPF e foto de perfil (não existem no schema, e o produto não tem uso para eles), "Plano Premium R$ 29,90/mês" (não há cobrança num produto de uso pessoal), "Compartilhar dados de uso para melhorias" e "Anúncios personalizados" (não coletamos analytics nem servimos anúncios).

Fica de fora também **criar conta bancária** — ver seção 8.

## 3. Decisões

### Decisão 1 — Três tratamentos, e "em breve" é uma promessa

O projeto já tinha padrão para o que ainda não existe: bloco desabilitado com selo "em breve". O que ele não tinha era como distinguir **"ainda não"** de **"nunca"** — e esta tela é feita dos dois em partes iguais.

| Tratamento | Quando se aplica | Como aparece |
|---|---|---|
| Real | O produto faz | Funciona |
| "Em breve" | Um sub-projeto futuro vai construir | Bloco desabilitado com selo |
| Fora do produto | Decisão de não ter | Não aparece na tela |

O selo "em breve" é uma promessa ao usuário. Colocá-lo sobre "Anúncios personalizados" prometeria algo que ninguém jamais vai construir — pior que omitir, porque cria expectativa. E omitir "Preferências do Copiloto", que tem dono anotado em spec, esconderia dívida que vale ficar visível.

O caso limite é "Contas e Integrações": a funcionalidade foi descartada, mas a seção tem conteúdo verdadeiro a dar (as contas existem, são manuais, moram em `/contas`). Por isso ela fica — sem selo, com explicação.

### Decisão 2 — Sub-rotas, não abas em estado de cliente

O mockup troca de seção com estado de cliente. Aqui cada seção é uma rota: `/configuracoes/perfil`, `/configuracoes/aparencia`, e assim por diante. `/configuracoes` redireciona para `/configuracoes/perfil`.

Três motivos. Cada seção busca só o que precisa — Perfil consulta o banco, Aparência não consulta nada, e com uma página só toda visita pagaria por todas. Cada seção vira alvo de E2E por URL, sem precisar clicar até ela. E "Meu perfil", no menu de usuário, ganha um destino que só existe se a seção for endereçável.

### Decisão 3 — Campo travado não trafega pelo cliente

`moedaBase` e `email` são somente leitura em Perfil. Isso poderia ser só uma questão de `readOnly` no formulário, e seria uma proteção falsa: uma chamada direta à Server Action ignora o formulário inteiro.

Então os campos travados **não entram no schema da ação**. Isso obriga uma mudança em `lib/db/profile.ts`: o `upsertProfile` existente recebe o registro inteiro (`Omit<Prisma.UserProfileUncheckedCreateInput, 'userId'>`), o que forçaria o cliente a devolver `moedaBase` para poder salvar o nome. Entra um `updateProfile(userId, data)` que toca apenas os campos editáveis. O `upsertProfile` continua onde está, servindo o onboarding, que é quem legitimamente escreve o registro completo.

A moeda é travada porque trocá-la não converte nada: `Transaction` não tem moeda própria, os valores são inteiros em centavos, e a tela formata tudo com `UserProfile.moedaBase`. Trocar BRL por USD transformaria R$ 1.000,00 em US$ 1.000,00 em toda a base — silenciosamente.

### Decisão 4 — O tema continua no localStorage

`ThemeProvider` já resolve tema com `useSyncExternalStore` sobre o localStorage, e o `<html>` recebe `data-theme` por um script inline em `app/layout.tsx` antes da primeira pintura. A seção Aparência apenas dá a esse mecanismo a interface que o design desenhou — dois cartões, Claro e Escuro.

Persistir no `UserProfile` faria o tema seguir a conta entre dispositivos, ao custo de uma migration, de uma leitura no servidor antes de pintar e de transformar a troca de tema em ida ao servidor. Para um produto de uso pessoal, onde o comportamento atual nunca incomodou, é caro demais para o que entrega. Se um dia incomodar, a troca é local: `ThemeProvider` é o único ponto que conhece a origem do valor.

O provider ganha `setTheme(theme)`, e `toggleTheme` passa a ser escrito sobre ele. `ThemeToggle` e `CabecalhoPagina` consomem apenas `toggleTheme` e não são afetados pela mudança — o `CabecalhoPagina` muda nesta entrega por outro motivo, o link de "Meu perfil".

## 4. Arquitetura

```
app/(app)/configuracoes/
  layout.tsx                 CabecalhoPagina + <SettingsNav /> + {children}
  SettingsNav.tsx            client — usePathname marca o item ativo
  page.tsx                   redirect('/configuracoes/perfil')
  perfil/        page.tsx  PerfilForm.tsx  actions.ts
  contas/        page.tsx
  copiloto/      page.tsx
  notificacoes/  page.tsx
  importacoes/   page.tsx
  aparencia/     page.tsx  AparenciaCards.tsx
  seguranca/     page.tsx  SenhaForm.tsx  actions.ts
  privacidade/   page.tsx  ExcluirContaModal.tsx  actions.ts

app/api/configuracoes/export/route.ts    GET → JSON do domínio do usuário

lib/db/profile.ts     (modificar) + updateProfile
lib/db/users.ts       (modificar) + hasPassword, updatePassword, deleteUser
lib/db/userData.ts    novo — exportUserData

components/layout/BlocoFuturo.tsx          extraído de NorteView.tsx
components/ui/ThemeProvider.tsx            (modificar) + setTheme
components/layout/CabecalhoPagina.tsx      (modificar) "Meu perfil" vira link
app/(app)/norte/NorteView.tsx              (modificar) importa BlocoFuturo
```

Rotas em português, porque o usuário as lê. Identificadores em inglês por padrão e em português quando nomeiam um conceito que o produto chama em português (`PerfilForm`, `salvarPerfil`, `BlocoFuturo`), como as seis telas ao lado já fazem.

O `layout.tsx` carrega o perfil uma vez, para o cabeçalho — as páginas de seção que não precisam de dado nenhum (Aparência, Copiloto, Notificações, Contas) não fazem consulta alguma.

**`BlocoFuturo` sai de dentro de `NorteView.tsx`.** Ele nasceu lá como função local; três seções desta tela precisam dele agora. Vai para `components/layout/`, ao lado de `EmConstrucao`, e `/norte` passa a importar. É extração pura: mesma marcação, mesmo `aria-disabled`, mesmo selo.

Nenhuma mudança de schema. Nenhuma dependência nova.

## 5. As seções reais

### Perfil

Editáveis: nome, país, objetivo, recebe salário fixo, salário aproximado, dia de pagamento — exatamente o conjunto que o onboarding coleta e que hoje não tem como corrigir. E-mail e moeda base renderizam como texto.

As opções de país, objetivo e dia de pagamento saem de `PAISES`, `OBJETIVOS` e `DIAS_PAGAMENTO` em `lib/finance/types.ts`, as mesmas listas que o onboarding consome. Duas telas escrevendo no mesmo campo a partir de listas diferentes é como se cria um valor que só uma delas sabe exibir.

**Desmarcar "recebo salário fixo" grava `salarioAproximado: null` e `diaPagamento: null`.** O onboarding pula esses passos quando a resposta é não; manter os valores antigos deixaria dado órfão que o produto continua lendo — e um salário fantasma alimenta cálculo de verdade.

O valor digitado é interpretado com `parseMoney(valor, perfil.moedaBase)`, com a moeda lida do banco, nunca do formulário.

### Aparência

Dois cartões, Claro e Escuro, cada um um `<button aria-pressed>`. O ativo recebe destaque de borda. É a única superfície da tela que não fala com o servidor.

### Segurança

O servidor decide o que renderizar, consultando `hasPassword(userId)` — que devolve boolean e nunca o hash.

- **Conta com senha:** senha atual, nova senha, confirmação. `bcrypt.compare` na atual; `bcrypt.hash(nova, 12)` na nova, mesmo custo do cadastro (`app/(auth)/actions.ts`).
- **Conta criada pelo Google:** `passwordHash` é nulo, e o `authorize` do provider Credentials já recusa esse login. A seção mostra um cartão explicando que o acesso é pelo Google e não há senha a alterar. A ação recusa igual, para quem a chamar direto.

**Atualização de 2026-09-04:** com "Continuar com Google" fora da tela de login, nenhuma conta nova nasce sem senha, e o ramo do cartão do Google deixa de ser alcançável pela interface. O ramo **fica onde está**: a decisão foi retirar o botão do front, não remover o provider, e apagar o ramo agora significaria reescrevê-lo no dia em que o botão voltar. Continua valendo como defesa para conta OAuth pré-existente ou criada por script — e a recusa no servidor (`recusa conta sem senha, mesmo com dados válidos`) não depende dele.

Abaixo, `BlocoFuturo` para duas etapas, biometria e sessões ativas.

### Importações

Link para `/importacoes` (real) e o `BlocoFuturo` do toggle de categorização sem revisão. A seção é curta de propósito: quase tudo de importação já tem tela própria.

### Contas e Integrações

Bloco único, sem selo: as contas do Echo são cadastradas manualmente, conexão bancária não faz parte deste produto, e o link leva a `/contas`.

## 6. Exportar e excluir

### Exportar

`GET /api/configuracoes/export` — Route Handler, e não Server Action, pelo mesmo motivo que a exportação de `/relatorios` registrou: o resultado é um arquivo para download. Responde `application/json` com `Content-Disposition: attachment`, nome `echo-dados-AAAA-MM-DD.json`.

`exportUserData(userId)`, em `lib/db/userData.ts`, devolve perfil, contas, cartões, categorias, transações, parcelas, orçamentos, metas com seus aportes, regras de categorização e importações. Valores em centavos e datas em ISO, como no banco — o arquivo é um despejo fiel, não um relatório.

**Ficam de fora do arquivo:** `passwordHash`, `Session` e os campos de token de `AuthAccount`. São segredos de autenticação, não "meus dados": exportá-los colocaria tokens OAuth vivos num arquivo na pasta de Downloads. Diferente do CSV de `/relatorios`, que recorta o mês corrente, aqui o recorte é a conta inteira.

### Excluir

Modal com confirmação por digitação do e-mail. O botão só habilita com correspondência exata — **e o servidor confere de novo** contra `session.user.email` antes de apagar, porque a validação do cliente não protege de uma chamada direta.

A ordem é `prisma.user.delete` e só então `signOut`. Invertida, a ação perderia a sessão antes de saber quem apagar. O cascade do schema leva o resto do domínio junto; nenhuma limpeza manual é necessária.

O cookie JWT sobrevive ao registro apagado, e isso já está resolvido desde a Fundação: `userExists` existe exatamente para esse caso, e `requireProfile` manda a sessão órfã para `/api/sessao-invalida`.

## 7. Casos limite e erros

Toda ação devolve o `ActionResult` que o projeto já usa (`{ ok: true } | { ok: false; error: string }`), e toda recusa acontece **no servidor**, não apenas no formulário: sessão expirada, senha atual incorreta, alteração de senha em conta sem senha, confirmação de exclusão divergente.

Exportação de conta vazia devolve 200 com as listas vazias — arquivo válido, mesma decisão que o CSV do mês já tomou. Perfil inexistente cai no `requireProfile`, que redireciona para o onboarding, como em todas as outras telas.

**Limitação registrada:** a sessão é JWT (`session: { strategy: 'jwt' }`), então trocar a senha **não** encerra sessões abertas em outros dispositivos — não há registro de sessão para invalidar. A tela não afirma o contrário, e é por isso que "Sessões ativas" fica como bloco futuro em vez de ser desenhada como se funcionasse.

### O conjunto: o que cada conta vê

O spec de Norte terminou aprendendo que defeito de composição não aparece quando se lê uma seção por vez. Esta tela tem três eixos que mudam o que a página mostra; a tabela é o gabarito de aceitação.

| Conta | Perfil | Segurança | Privacidade |
|---|---|---|---|
| Cadastro por e-mail e senha, com salário fixo | Todos os campos, incluindo salário e dia de pagamento | Formulário de senha + 3 blocos futuros | Exporta com dados; exclui |
| Cadastro por e-mail e senha, sem salário fixo | Salário e dia de pagamento ocultos pelo toggle desmarcado | Idêntico ao acima | Idêntico ao acima |
| Login pelo Google (ver nota) | Idêntico — o perfil não depende do provider | Cartão "seu acesso é pelo Google" + 3 blocos futuros | Idêntico ao acima |
| Conta recém-criada, sem transação nenhuma | Campos preenchidos pelo onboarding | Conforme o provider | Exporta arquivo válido com listas vazias |

Nenhuma linha da tabela mostra tela vazia: mesmo a conta recém-criada tem perfil (o onboarding é obrigatório) e tem o que exportar. Diferente de `/norte`, esta tela nunca fica muda.

**Nota de 2026-09-04 — a linha do Google.** Com o botão fora da tela de login, essa conta não pode mais ser produzida pelo fluxo normal; conferi-la exige um `UPDATE users SET "passwordHash" = NULL` no `echo_test`. Ela deixa de ser linha de aceitação obrigatória e passa a ser verificação sob demanda, para quando o botão voltar. As outras três linhas continuam valendo, e as duas do meio são exatamente a conta que `e2e/configuracoes.spec.ts` cria.

## 8. Dívida registrada, não paga aqui

**Nenhuma tela do produto cria conta bancária.** `prisma.account.create` aparece apenas em `prisma/seed.ts` e em testes; a importação exige uma conta existente — `UploadForm` tem o estado vazio "Nenhuma conta cadastrada" e não oferece saída. Na prática, um usuário novo que passe pelo onboarding não consegue cadastrar a primeira conta.

É dívida do Sub-projeto 1, e a seção "Contas e Integrações" desta tela é onde ela fica mais visível — mas cadastro de conta é funcionalidade de domínio, não configuração, e o lugar dela é `/contas`. Fica anotado aqui porque este spec foi onde o buraco apareceu.

## 9. Testes

| Camada | Cobre |
|---|---|
| Componentes | `PerfilForm` limpando salário e dia ao desmarcar o toggle; `AparenciaCards` com `aria-pressed` no tema ativo; `SenhaForm`; `SettingsNav` marcando o item pelo `usePathname`; `BlocoFuturo` |
| Ações | Cada recusa de servidor da seção 7, e que o schema de Perfil não aceita `moedaBase` nem `email` |
| Integração (`lib/db`) | `updateProfile` preserva moeda e e-mail; `exportUserData` filtra por `userId` e não devolve `passwordHash` nem tokens; `deleteUser` leva o domínio junto no cascade; `hasPassword` distingue conta Google de conta com senha |
| E2E | `/configuracoes` redireciona para `/perfil`; editar o nome reflete no cabeçalho; trocar o tema; exportar devolvendo `Content-Disposition`; excluir conta caindo no login |

O teste de vazamento em `exportUserData` é o que mais importa. É o único ponto do produto que serializa um usuário inteiro para um arquivo, e a regressão clássica é alguém trocar um `select` por um `include` conveniente e levar o hash de senha junto — sem que nada quebre.

## 10. Referência de design

`Dashboard v2.dc.html`, no projeto [Copiloto financeiro com IA](https://claude.ai/design/p/3bbfd6b0-b1b1-4cdd-aa5e-3d1c0ecb6782) do Claude Design: `SETTINGS_SECTIONS`, os grupos de toggle e a grade `220px 1fr` com navegação lateral fixa.

Duas notas sobre a fonte. O `Dashboard v2` foi editado depois do spec de Norte e hoje traz "Bússola" no logo da barra lateral — o Norte registrou essa renomeação como característica do `v3`. O produto continua se chamando Echo em todo o código; adotar o nome novo é decisão de redesign, com escopo próprio, e não muda nada nesta tela. E o modal "Categorias e regras" que o design guarda em Configurações já foi implementado em `/transacoes` nos Sub-projetos 1 e 2 — por isso não há seção de categorias aqui.
