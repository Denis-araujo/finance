import type { LinhaImportada, ResultadoParse } from './tipos'

const CABECALHO_ESPERADO = ['data', 'valor', 'identificador', 'descrição']

/**
 * Divide uma linha de CSV respeitando aspas — descrições do Nubank contêm
 * vírgula com frequência ("Loja, filial centro"), e um split simples
 * quebraria a linha em campos demais.
 */
export function dividirCamposCsv(linha: string): string[] {
  const campos: string[] = []
  let atual = ''
  let dentroDeAspas = false

  for (let i = 0; i < linha.length; i++) {
    const char = linha[i]
    if (char === '"') {
      // Aspas duplicadas dentro de campo entre aspas representam uma aspa literal.
      if (dentroDeAspas && linha[i + 1] === '"') {
        atual += '"'
        i++
      } else {
        dentroDeAspas = !dentroDeAspas
      }
    } else if (char === ',' && !dentroDeAspas) {
      campos.push(atual)
      atual = ''
    } else {
      atual += char
    }
  }
  campos.push(atual)

  return campos.map((c) => c.trim())
}

/**
 * Datas só-de-calendário são construídas em UTC ("YYYY-MM-DD" via
 * `Date.UTC`), o mesmo formato que lib/finance/transactions.ts espera nos
 * seus getters UTC. Usar `new Date(texto)` direto daria o mesmo resultado
 * aqui, mas validar campo a campo é o que permite rejeitar "2026-13-45",
 * que o construtor aceitaria como data deslocada.
 */
export function parseDataIso(texto: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto)
  if (!match) return null

  const ano = Number(match[1])
  const mes = Number(match[2])
  const dia = Number(match[3])
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null

  const data = new Date(Date.UTC(ano, mes - 1, dia))
  // Rejeita datas que "transbordam" (31 de fevereiro vira 3 de março).
  if (data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) return null

  return data
}

/**
 * O valor do extrato/fatura vem em formato pt-BR: vírgula como separador
 * decimal, ponto como separador de milhar (ex.: "2.816,09"), e em estornos
 * o sinal de negativo pode vir separado do número por um espaço
 * (ex.: "- 2.816,09"). Validado contra um export real do Nubank — a
 * suposição anterior (ponto decimal, independente da moeda da conta) não
 * se confirmou; o formato do arquivo é sempre pt-BR, não o formato de
 * exibição da conta de destino, por isso o parse não delega a `parseMoney`.
 */
export function parseValorCsv(texto: string): number | null {
  const semEspacos = texto.trim().replace(/\s+/g, '')
  if (semEspacos === '') return null

  const negativo = semEspacos.startsWith('-')
  const corpo = negativo ? semEspacos.slice(1) : semEspacos

  if (!/^(\d{1,3}(\.\d{3})*|\d+)(,\d{1,2})?$/.test(corpo)) return null

  const normalizado = corpo.replace(/\./g, '').replace(',', '.')
  const decimal = Number(normalizado)
  if (!Number.isFinite(decimal)) return null

  const centavos = Math.round(decimal * 100)
  return negativo ? -centavos : centavos
}

export function separarLinhas(csv: string): string[] {
  return csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '')
}

export function parseNubankExtrato(csv: string): ResultadoParse {
  const linhas = separarLinhas(csv)
  if (linhas.length === 0) {
    return { ok: false, erro: 'O arquivo está vazio.' }
  }

  const cabecalho = dividirCamposCsv(linhas[0]).map((c) => c.toLowerCase())
  const confere = CABECALHO_ESPERADO.every((esperado, i) => cabecalho[i] === esperado)
  if (!confere) {
    return {
      ok: false,
      erro: 'Este arquivo não parece um extrato do Nubank. Esperado: Data, Valor, Identificador, Descrição.',
    }
  }

  const resultado: LinhaImportada[] = []
  let malformadas = 0

  for (const linha of linhas.slice(1)) {
    const campos = dividirCamposCsv(linha)
    if (campos.length < 4) {
      malformadas++
      continue
    }

    const data = parseDataIso(campos[0])
    const centavos = parseValorCsv(campos[1])
    const descricao = campos[3]

    // Valor zero é descartado: não move saldo e quase sempre é linha de
    // controle do banco, não transação de verdade.
    if (data === null || centavos === null || centavos === 0 || descricao === '') {
      malformadas++
      continue
    }

    resultado.push({
      data,
      valor: Math.abs(centavos),
      descricao,
      tipo: centavos < 0 ? 'DESPESA' : 'RECEITA',
    })
  }

  return { ok: true, linhas: resultado, malformadas }
}
