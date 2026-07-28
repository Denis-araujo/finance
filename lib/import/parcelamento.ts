export interface InstallmentLabel {
  /** Descrição sem o sufixo " - Parcela N/M". */
  cleanDescription: string
  current: number
  total: number
}

/**
 * Vive separado de `parseNubankFatura` de propósito: detectar parcelamento é
 * análise de texto sobre a descrição, mesma natureza de `matchRule`. A
 * convenção "Parcela N/M" aparece em faturas de outros bancos, então
 * separada ela é reaproveitável quando entrar um segundo parser.
 *
 * O `.*?` é preguiçoso e o `$` ancora no fim, então o rótulo casado é sempre
 * o último — um hífen no nome da loja ("Casa-Grande Móveis") fica na
 * descrição em vez de cortá-la.
 */
const INSTALLMENT_PATTERN = /^(.*?)\s*-\s*parcela\s+(\d+)\s*\/\s*(\d+)$/i

export function parseInstallmentLabel(description: string): InstallmentLabel | null {
  const match = INSTALLMENT_PATTERN.exec(description.trim())
  if (!match) return null

  const current = Number(match[2])
  const total = Number(match[3])

  // "1/1" não é parcelamento, e "0/5" ou "7/5" são dado corrompido — em
  // nenhum dos casos faz sentido criar um Installment.
  if (total < 2 || current < 1 || current > total) return null

  const cleanDescription = match[1].trim()
  if (cleanDescription === '') return null

  return { cleanDescription, current, total }
}
