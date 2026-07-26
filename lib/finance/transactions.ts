export type TipoTransacao = 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA'

export interface TransacaoFiltravel {
  id: string
  descricao: string
  valor: number
  data: Date
  tipo: TipoTransacao
  categoryId: string | null
  accountId: string | null
  creditCardId: string | null
}

export interface Totais {
  totalIn: number
  totalOut: number
  net: number
}

export function computeTotals(transacoes: Pick<TransacaoFiltravel, 'valor' | 'tipo'>[]): Totais {
  let totalIn = 0
  let totalOut = 0
  for (const t of transacoes) {
    if (t.tipo === 'RECEITA') totalIn += t.valor
    if (t.tipo === 'DESPESA') totalOut += t.valor
  }
  return { totalIn, totalOut, net: totalIn - totalOut }
}

/**
 * Para o painel "Categorias" (% dos gastos por categoria) — só considera
 * despesas, "gasto" não inclui receita. Categoria sem nenhuma despesa
 * simplesmente não aparece no Map (equivalente a 0%).
 */
export function computeCategoryExpenseShares(
  transacoes: Pick<TransacaoFiltravel, 'valor' | 'tipo' | 'categoryId'>[],
): Map<string, number> {
  const despesas = transacoes.filter((t) => t.tipo === 'DESPESA')
  const totalDespesas = despesas.reduce((soma, t) => soma + t.valor, 0)

  const valorPorCategoria = new Map<string, number>()
  for (const t of despesas) {
    if (!t.categoryId) continue
    valorPorCategoria.set(t.categoryId, (valorPorCategoria.get(t.categoryId) ?? 0) + t.valor)
  }

  const percentualPorCategoria = new Map<string, number>()
  for (const [categoryId, valor] of valorPorCategoria) {
    percentualPorCategoria.set(
      categoryId,
      totalDespesas > 0 ? Math.round((valor / totalDespesas) * 100) : 0,
    )
  }
  return percentualPorCategoria
}

// Getters UTC pelo mesmo motivo de inicioDoDia logo abaixo: data e
// referencia chegam como meia-noite UTC, e getters locais deslocariam o
// mês em fusos negativos como o do Brasil bem no primeiro dia do mês.
export function isSameMonth(data: Date, referencia: Date): boolean {
  return (
    data.getUTCFullYear() === referencia.getUTCFullYear() && data.getUTCMonth() === referencia.getUTCMonth()
  )
}

export interface GrupoPorData<T> {
  dateLabel: string
  items: T[]
}

/**
 * Usa getters UTC, não locais — `data` sempre chega aqui como meia-noite
 * UTC (vem de um input `<input type="date">` ou de uma string "YYYY-MM-DD"
 * do seed). Getters locais deslocariam o dia em fusos negativos como o do
 * Brasil, um bug do mesmo tipo que `parseMoney` evita para ponto flutuante.
 */
function inicioDoDia(data: Date): number {
  return Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate())
}

function rotuloData(data: Date, hoje: Date): string {
  const dia = inicioDoDia(data)
  const hojeInicio = inicioDoDia(hoje)
  const ontemInicio = hojeInicio - 86_400_000

  if (dia === hojeInicio) return 'Hoje'
  if (dia === ontemInicio) return 'Ontem'

  const formatado = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(data)

  return data.getUTCFullYear() === hoje.getUTCFullYear()
    ? formatado
    : `${formatado} de ${data.getUTCFullYear()}`
}

export function groupByDate<T extends { data: Date }>(transacoes: T[], hoje: Date): GrupoPorData<T>[] {
  const grupos = new Map<number, { label: string; items: T[] }>()

  for (const t of transacoes) {
    const chave = inicioDoDia(t.data)
    const existente = grupos.get(chave)
    if (existente) {
      existente.items.push(t)
    } else {
      grupos.set(chave, { label: rotuloData(t.data, hoje), items: [t] })
    }
  }

  return [...grupos.entries()]
    .sort(([a], [b]) => b - a)
    .map(([, grupo]) => ({ dateLabel: grupo.label, items: grupo.items }))
}

export type FiltroConta =
  | { tipo: 'todas' }
  | { tipo: 'conta'; accountId: string; creditCardIds: string[] }
  | { tipo: 'cartao'; creditCardId: string }

export interface FiltroPeriodo {
  inicio: Date | null
  fim: Date | null
}

export interface Filtros {
  busca: string
  categoryId: string | null
  conta: FiltroConta
  tipoTransacao: TipoTransacao | null
  periodo: FiltroPeriodo
}

export const FILTROS_VAZIOS: Filtros = {
  busca: '',
  categoryId: null,
  conta: { tipo: 'todas' },
  tipoTransacao: null,
  periodo: { inicio: null, fim: null },
}

export function filterTransactions<T extends TransacaoFiltravel>(
  transacoes: T[],
  filtros: Filtros,
): T[] {
  const busca = filtros.busca.trim().toLowerCase()

  return transacoes.filter((t) => {
    if (busca && !t.descricao.toLowerCase().includes(busca)) return false
    if (filtros.categoryId && t.categoryId !== filtros.categoryId) return false
    if (filtros.tipoTransacao && t.tipo !== filtros.tipoTransacao) return false
    if (filtros.conta.tipo === 'conta') {
      // Selecionar a conta inclui as transações lançadas nos cartões dela —
      // um cartão é "parte" da conta, não uma coisa separada. Sem isso, uma
      // transação de cartão (accountId null, creditCardId setado) nunca
      // apareceria ao filtrar só pela conta.
      const pertenceAConta =
        t.accountId === filtros.conta.accountId ||
        (t.creditCardId !== null && filtros.conta.creditCardIds.includes(t.creditCardId))
      if (!pertenceAConta) return false
    }
    if (filtros.conta.tipo === 'cartao' && t.creditCardId !== filtros.conta.creditCardId) return false
    if (filtros.periodo.inicio && t.data.getTime() < filtros.periodo.inicio.getTime()) return false
    if (filtros.periodo.fim && t.data.getTime() > filtros.periodo.fim.getTime()) return false
    return true
  })
}
