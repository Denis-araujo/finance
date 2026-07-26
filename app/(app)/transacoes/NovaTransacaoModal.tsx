import type { Category, Currency } from '@prisma/client'
import type { ContaComCartoes } from '@/lib/db/accounts'

interface NovaTransacaoModalProps {
  aberto: boolean
  onFechar: () => void
  categorias: Category[]
  contas: ContaComCartoes[]
  moedaBase: Currency
}

// Stub temporário — a implementação completa é feita na Task 7.
export function NovaTransacaoModal(_props: NovaTransacaoModalProps) {
  return null
}
