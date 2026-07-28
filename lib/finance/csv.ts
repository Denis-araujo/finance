import type { TransactionKind } from './series'

export interface ExportableTransaction {
  date: Date
  amount: number
  kind: TransactionKind
  description: string
  categoryName: string | null
  accountName: string | null
}

/**
 * Cabeçalho em português porque é texto que o usuário lê ao abrir o arquivo
 * numa planilha. As duas primeiras colunas seguem o formato do extrato do
 * Nubank (data ISO, valor com ponto decimal e sinal), mantendo compatibilidade
 * com as regras de escape de campo em `dividirCamposCsv`.
 */
const HEADER = 'Data,Valor,Descrição,Categoria,Conta'

/**
 * Campo com vírgula, aspas ou quebra de linha vai entre aspas, e aspas
 * internas viram aspas duplicadas — a mesma convenção que
 * `dividirCamposCsv` (lib/import/nubankExtrato.ts) sabe ler de volta.
 */
function escapeField(value: string): string {
  if (!/[",\n\r]/.test(value)) return value
  return `"${value.replace(/"/g, '""')}"`
}

export function serializeTransactionsCsv(transactions: ExportableTransaction[]): string {
  const rows = transactions.map((transaction) => {
    // `amount` é sempre positivo no banco; o sinal vem do tipo.
    const signed = transaction.kind === 'RECEITA' ? transaction.amount : -transaction.amount

    return [
      transaction.date.toISOString().slice(0, 10),
      (signed / 100).toFixed(2),
      escapeField(transaction.description),
      escapeField(transaction.categoryName ?? ''),
      escapeField(transaction.accountName ?? ''),
    ].join(',')
  })

  return [HEADER, ...rows].join('\n')
}
