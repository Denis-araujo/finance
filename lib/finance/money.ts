/**
 * Valores monetários em centavos inteiros. Nunca use `number` cru para
 * dinheiro no resto do código — ponto flutuante acumula erro de
 * arredondamento que só aparece depois de muitas operações.
 */
export type Cents = number

export type Currency = 'BRL' | 'USD' | 'EUR' | 'GBP'

const LOCALE_BY_CURRENCY: Record<Currency, string> = {
  BRL: 'pt-BR',
  USD: 'en-US',
  EUR: 'de-DE',
  GBP: 'en-GB',
}

/** Moedas cujo formato usa vírgula como separador decimal. */
const COMMA_DECIMAL: ReadonlySet<Currency> = new Set<Currency>(['BRL', 'EUR'])

export function fromDecimal(value: number): Cents {
  return Math.round(value * 100)
}

export function toDecimal(cents: Cents): number {
  return cents / 100
}

/**
 * Lê uma string digitada pelo usuário ou vinda de um arquivo importado.
 * Retorna null em vez de lançar: entrada inválida é caso esperado, não erro.
 */
export function parseMoney(input: string, currency: Currency): Cents | null {
  const trimmed = input.trim()
  if (trimmed === '') return null

  // Remove tudo que não seja dígito, separador ou sinal de negativo.
  let cleaned = trimmed.replace(/[^\d.,-]/g, '')
  if (cleaned === '' || cleaned === '-') return null

  const negative = cleaned.startsWith('-')
  if (negative) cleaned = cleaned.slice(1)

  if (COMMA_DECIMAL.has(currency)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.')
  } else {
    cleaned = cleaned.replace(/,/g, '')
  }

  const parsed = Number(cleaned)
  if (!Number.isFinite(parsed)) return null

  const cents = fromDecimal(parsed)
  return negative ? -cents : cents
}

export function formatMoney(cents: Cents, currency: Currency): string {
  return new Intl.NumberFormat(LOCALE_BY_CURRENCY[currency], {
    style: 'currency',
    currency,
  }).format(toDecimal(cents))
}

export function addMoney(a: Cents, b: Cents): Cents {
  return a + b
}

export function subtractMoney(a: Cents, b: Cents): Cents {
  return a - b
}

export function sumMoney(values: Cents[]): Cents {
  return values.reduce((total, value) => total + value, 0)
}

export function multiplyMoney(cents: Cents, factor: number): Cents {
  return Math.round(cents * factor)
}

/**
 * Divide um total em parcelas. O resto da divisão vai para a primeira
 * parcela — convenção do mercado brasileiro. A soma das parcelas é sempre
 * exatamente igual ao total, que é a propriedade que importa.
 */
export function splitInstallments(total: Cents, count: number): Cents[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`Número de parcelas inválido: ${count}`)
  }

  const base = Math.floor(total / count)
  const remainder = total - base * count

  return Array.from({ length: count }, (_, index) =>
    index === 0 ? base + remainder : base,
  )
}
