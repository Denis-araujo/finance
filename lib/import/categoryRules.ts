/**
 * Subconjunto de `CategoryRule` que o matching precisa. Tipo próprio em vez
 * do modelo do Prisma para manter lib/import/ livre de dependência de banco,
 * pela mesma razão que lib/finance/ não importa Prisma.
 */
export interface RegraAplicavel {
  padraoDescricao: string
  categoryId: string
  ativa: boolean
}

/**
 * Casa por "contém, sem diferenciar maiúsculas" — mesma semântica da busca
 * em `filterTransactions`, para o usuário não precisar aprender duas regras
 * de matching diferentes no mesmo app.
 *
 * Em conflito, o padrão mais longo vence: "uber eats" é mais específico que
 * "uber" e ganha. Isso evita ter que expor ordenação manual de regras na UI.
 * Empate de comprimento é resolvido pela ordem da lista, que vem ordenada
 * do banco — arbitrário, mas determinístico.
 */
export function matchRule(descricao: string, regras: RegraAplicavel[]): string | null {
  const alvo = descricao.toLowerCase()

  const candidatas = regras
    .filter((r) => r.ativa)
    .map((r) => ({ ...r, padrao: r.padraoDescricao.trim().toLowerCase() }))
    // Padrão vazio casaria com qualquer descrição — as Server Actions já
    // recusam criar uma regra assim, mas dados antigos ou uma chamada fora
    // da UI não podem virar "categoriza tudo".
    .filter((r) => r.padrao !== '' && alvo.includes(r.padrao))

  if (candidatas.length === 0) return null

  let vencedora = candidatas[0]
  for (const candidata of candidatas.slice(1)) {
    if (candidata.padrao.length > vencedora.padrao.length) {
      vencedora = candidata
    }
  }

  return vencedora.categoryId
}

/**
 * Mesmo casamento de `matchRule`, mas restringe as regras consideradas às
 * que apontam para uma categoria do mesmo `tipo` da linha antes de casar.
 *
 * `matchRule` é um matcher de string puro e não tem noção de `tipo` — sem
 * este filtro, uma regra "netflix" → Lazer (DESPESA) casaria também com uma
 * linha de estorno "NETFLIX ESTORNO" (RECEITA), pendurando uma categoria de
 * despesa numa receita. `createTransaction` e `recategorize` (lib/db/transactions)
 * recusam exatamente essa combinação em qualquer outro caminho — a mesma
 * invariante precisa valer para categorização automática na importação.
 *
 * `tipoCategoria` é `string` (não o enum do Prisma) para não criar
 * dependência de banco neste módulo — o mesmo motivo de `RegraAplicavel`
 * existir em vez de usar o tipo do model direto. `Category.tipo` no banco
 * também aceita `TRANSFERENCIA`, mas linhas importadas só são RECEITA ou
 * DESPESA, então essas regras nunca casam com nada aqui — o que é o
 * comportamento certo.
 */
export function matchRuleDoTipo(
  descricao: string,
  tipo: 'RECEITA' | 'DESPESA',
  regras: (RegraAplicavel & { tipoCategoria: string })[],
): string | null {
  return matchRule(
    descricao,
    regras.filter((r) => r.tipoCategoria === tipo),
  )
}
