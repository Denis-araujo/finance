import type { LinhaImportada } from '@/lib/import/tipos'
import type { RegraAplicavel } from '@/lib/import/categoryRules'
import type { TransacaoExistente } from './dedupe'

export interface FindOrCreateMerchantInput {
  userId: string
  merchantKey: string
  nomeExibicao: string
}

export interface FindOrCreateInstallmentInput {
  userId: string
  creditCardId: string
  description: string
  totalCount: number
  installmentAmount: number
  currentNumber: number
  transactionDate: Date
}

/**
 * Modela o XOR conta/cartão no nível de tipo: só é possível construir um
 * destino com um dos dois, o que evita depender só da CHECK do banco.
 */
export type DestinoImportacao =
  | { accountId: string; creditCardId?: undefined }
  | { accountId?: undefined; creditCardId: string }

/**
 * Linha pronta para `createImportComLinhas` gravar: já passou por dedupe,
 * categorização e (quando aplicável) resolução de parcela.
 */
export type LinhaParaGravar = LinhaImportada & {
  categoryId: string | null
  /** Preenchido só quando a linha é parcela de uma compra parcelada. */
  installmentId?: string | null
  /** Null quando a descrição não rende uma chave de merchant utilizável. */
  merchantId?: string | null
}

/** Funções de I/O injetadas pelo chamador — mantém o pipeline puro. */
export type Porta = {
  buscarExistentesNoPeriodo: (
    userId: string,
    destino: DestinoImportacao,
    de: Date,
    ate: Date,
  ) => Promise<TransacaoExistente[]>
  listUserRules: (userId: string) => Promise<(RegraAplicavel & { tipoCategoria: string })[]>
  findOrCreateInstallment: (input: FindOrCreateInstallmentInput) => Promise<string>
  findOrCreateMerchant: (input: FindOrCreateMerchantInput) => Promise<string>
}

export type ContextoIngestao = {
  userId: string
  destino: DestinoImportacao
  tipoImportacao: 'extrato' | 'fatura'
}

export type ResultadoIngestao = {
  linhasParaGravar: LinhaParaGravar[]
  duplicadas: number
}
