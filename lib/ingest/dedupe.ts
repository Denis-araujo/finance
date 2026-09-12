import type { LinhaImportada } from '../import/tipos'

export interface TransacaoExistente {
  data: Date
  valor: number
  descricao: string
}

/**
 * Chave de identidade de uma transação para fins de importação: dia + valor
 * + descrição normalizada. Não inclui o `Identificador` do extrato porque a
 * fatura não tem campo equivalente — uma chave diferente por formato
 * significaria dois comportamentos de dedupe para explicar e testar.
 *
 * Só o dia entra, não a hora: transação importada é sempre meia-noite UTC,
 * mas uma lançada manualmente pelo usuário pode ter horário, e as duas
 * precisam colidir.
 */
export function chaveDuplicata(t: TransacaoExistente): string {
  const dia = t.data.toISOString().slice(0, 10)
  const descricao = t.descricao.trim().toLowerCase()
  return `${dia}|${t.valor}|${descricao}`
}

/**
 * Remove linhas que já existem no banco e, de quebra, linhas repetidas
 * dentro do próprio arquivo — reimportar um arquivo que já contém a mesma
 * compra duas vezes é indistinguível de uma duplicata real, e a spec
 * (seção 7) aceita descartar a segunda: duplicar saldo em silêncio é pior.
 */
export function filtrarDuplicatas<T extends LinhaImportada = LinhaImportada>(
  linhas: T[],
  existentes: TransacaoExistente[],
): { novas: T[]; duplicadas: number } {
  const vistas = new Set(existentes.map(chaveDuplicata))
  const novas: T[] = []
  let duplicadas = 0

  for (const linha of linhas) {
    const chave = chaveDuplicata(linha)
    if (vistas.has(chave)) {
      duplicadas++
      continue
    }
    vistas.add(chave)
    novas.push(linha)
  }

  return { novas, duplicadas }
}

/**
 * Limita a consulta de duplicatas ao período do arquivo, em vez de carregar
 * todas as transações da conta.
 */
export function intervaloDeDatas<T extends LinhaImportada = LinhaImportada>(
  linhas: T[],
): { de: Date; ate: Date } | null {
  if (linhas.length === 0) return null

  let de = linhas[0].data
  let ate = linhas[0].data
  for (const linha of linhas.slice(1)) {
    if (linha.data < de) de = linha.data
    if (linha.data > ate) ate = linha.data
  }

  return { de, ate }
}
