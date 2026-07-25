import type { Currency } from './money'

export type { Currency }

export const MOEDAS: ReadonlyArray<{ code: Currency; symbol: string }> = [
  { code: 'BRL', symbol: 'R$' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
]

export const PAISES: ReadonlyArray<{
  code: string
  flag: string
  label: string
  currency: Currency
}> = [
  { code: 'BR', flag: '🇧🇷', label: 'Brasil', currency: 'BRL' },
  { code: 'PT', flag: '🇵🇹', label: 'Portugal', currency: 'EUR' },
  { code: 'US', flag: '🇺🇸', label: 'Estados Unidos', currency: 'USD' },
  { code: 'OTHER', flag: '🌍', label: 'Outro país', currency: 'USD' },
]

export const DIAS_PAGAMENTO = [
  'Dia 1', 'Dia 5', 'Dia 10', 'Dia 15', 'Dia 20', 'Último dia útil',
] as const

export const OBJETIVOS = [
  { id: 'ECONOMIZAR', label: 'Economizar' },
  { id: 'ORGANIZAR', label: 'Organizar meus gastos' },
  { id: 'DIVIDAS', label: 'Sair das dívidas' },
  { id: 'INVESTIR', label: 'Investir' },
  { id: 'CARTOES', label: 'Controlar cartões' },
] as const
