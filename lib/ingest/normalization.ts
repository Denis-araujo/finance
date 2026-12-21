// Chave canônica do estabelecimento a partir da descrição da transação.
// Algoritmo: spec da Fase 1 §5.2. Formatos presumidos (sem export real): ver §6.
// Regra de ouro: na dúvida, NÃO juntar estabelecimentos diferentes.

/** Prefixos de operação do extrato de conta. `pix` marca os que levam ao passo 2. */
const OPERATION_PREFIXES: ReadonlyArray<{ text: string; pix: boolean }> = [
  { text: 'Compra no débito - ', pix: false },
  { text: 'Compra no crédito - ', pix: false },
  { text: 'Pagamento efetuado - ', pix: false },
  { text: 'Pagamento de boleto efetuado - ', pix: false },
  { text: 'Transferência enviada pelo Pix - ', pix: true },
  { text: 'Transferência recebida pelo Pix - ', pix: true },
  { text: 'Transferência Recebida - ', pix: true },
  { text: 'Transferência enviada - ', pix: true },
]

/** Lista fechada de adquirentes/subadquirentes; não ampliar sem export real (spec §5.2 passo 3). */
const ACQUIRER_PREFIX = /^(?:PAG|IFD|MP|PG|PP|EC|SUMUP|MERCADOPAGO)\s*\*/i

const UF_CODES: ReadonlySet<string> = new Set(
  'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'
    .toLowerCase()
    .split(' '),
)

/** Remove acentos (NFD + marcas combinantes) e passa para minúsculas. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function normalizeMerchantKey(descricao: string): string | null {
  // NFC garante que cada caractere acentuado ocupa uma posição, mantendo
  // os índices da string original e da dobrada alinhados no passo 1.
  let text = descricao.normalize('NFC')

  // Passo 1: prefixo de operação (sem diferenciar caixa/acento).
  let isPix = false
  const folded = fold(text)
  for (const prefix of OPERATION_PREFIXES) {
    if (folded.startsWith(fold(prefix.text))) {
      text = text.slice(prefix.text.length)
      isPix = prefix.pix
      break
    }
  }

  // Passo 2: em Pix/transferência, só o nome da contraparte.
  if (isPix) text = text.split(' - ')[0]

  // Passo 3: prefixo de adquirente.
  text = text.replace(ACQUIRER_PREFIX, '')

  // Passo 4: sufixo " <UF>" no fim (cidade por extenso/truncada fica).
  const uf = /^(.*\S)\s+(\p{L}{2})$/u.exec(text.trim())
  if (uf && UF_CODES.has(fold(uf[2]))) text = uf[1]

  // Passos 5 e 6: sem acento, minúsculas, só letras/dígitos separados por espaço.
  text = fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ')

  // Passo 7: descarta número de pedido/terminal — token só de dígitos, com 4+
  // dígitos e depois de ao menos um token com letra. Números curtos ou
  // iniciais (`99 POP`, `BAR 28`, `Posto 7`) identificam o estabelecimento e ficam.
  let sawLetterToken = false
  const tokens: string[] = []
  for (const token of text.split(' ')) {
    if (token === '') continue
    if (sawLetterToken && /^\p{N}{4,}$/u.test(token)) continue
    if (/\p{L}/u.test(token)) sawLetterToken = true
    tokens.push(token)
  }

  // Passo 8: vazio ou sem nenhuma letra (`12345`, `99`) não identifica nada.
  const key = tokens.join(' ')
  return /\p{L}/u.test(key) ? key : null
}
