import type { LinhaImportada, ResultadoParse } from './tipos'
import {
  dividirCamposCsv,
  parseDataIso,
  parseValorCsv,
  separarLinhas,
} from './nubankExtrato'

const CABECALHO_ESPERADO = ['date', 'title', 'amount']

/**
 * A fatura inverte a convenção de sinal do extrato: aqui um valor positivo
 * é uma compra (despesa) e um negativo é estorno ou pagamento da fatura
 * (entrada). Por isso este parser existe separado, e não como parâmetro do
 * outro — a diferença é semântica, não só de nome de coluna.
 */
export function parseNubankFatura(csv: string): ResultadoParse {
  const linhas = separarLinhas(csv)
  if (linhas.length === 0) {
    return { ok: false, erro: 'O arquivo está vazio.' }
  }

  const cabecalho = dividirCamposCsv(linhas[0]).map((c) => c.toLowerCase())
  const confere = CABECALHO_ESPERADO.every((esperado, i) => cabecalho[i] === esperado)
  if (!confere) {
    return {
      ok: false,
      erro: 'Este arquivo não parece uma fatura do Nubank. Esperado: date, title, amount.',
    }
  }

  const resultado: LinhaImportada[] = []
  let malformadas = 0

  for (const linha of linhas.slice(1)) {
    const campos = dividirCamposCsv(linha)
    if (campos.length < 3) {
      malformadas++
      continue
    }

    const data = parseDataIso(campos[0])
    const descricao = campos[1]
    const centavos = parseValorCsv(campos[2])

    if (data === null || centavos === null || centavos === 0 || descricao === '') {
      malformadas++
      continue
    }

    resultado.push({
      data,
      valor: Math.abs(centavos),
      descricao,
      tipo: centavos > 0 ? 'DESPESA' : 'RECEITA',
    })
  }

  return { ok: true, linhas: resultado, malformadas }
}
