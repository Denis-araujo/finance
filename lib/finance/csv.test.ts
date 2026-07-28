import { describe, it, expect } from 'vitest'
import { serializeTransactionsCsv, type ExportableTransaction } from './csv'

const CABECALHO = 'Data,Valor,Descrição,Categoria,Conta'

function tx(overrides: Partial<ExportableTransaction> = {}): ExportableTransaction {
  return {
    date: overrides.date ?? new Date('2026-07-20T00:00:00Z'),
    amount: overrides.amount ?? 3_450,
    kind: overrides.kind ?? 'DESPESA',
    description: overrides.description ?? 'Supermercado',
    categoryName: overrides.categoryName !== undefined ? overrides.categoryName : 'Alimentação',
    accountName: overrides.accountName !== undefined ? overrides.accountName : 'Conta corrente',
  }
}

describe('serializeTransactionsCsv', () => {
  it('devolve só o cabeçalho quando não há transações', () => {
    expect(serializeTransactionsCsv([])).toBe(CABECALHO)
  })

  it('escreve despesa com valor negativo, no formato do extrato', () => {
    const csv = serializeTransactionsCsv([tx()])
    expect(csv).toBe(`${CABECALHO}\n2026-07-20,-34.50,Supermercado,Alimentação,Conta corrente`)
  })

  it('escreve receita com valor positivo', () => {
    const csv = serializeTransactionsCsv([tx({ kind: 'RECEITA', amount: 500_000, description: 'Salário' })])
    expect(csv).toContain('5000.00,Salário')
  })

  it('põe entre aspas a descrição que contém vírgula', () => {
    const csv = serializeTransactionsCsv([tx({ description: 'Loja, filial centro' })])
    expect(csv).toContain('"Loja, filial centro"')
  })

  it('duplica aspas dentro do campo', () => {
    const csv = serializeTransactionsCsv([tx({ description: 'Bar do "Zé"' })])
    expect(csv).toContain('"Bar do ""Zé"""')
  })

  it('deixa vazio o campo de categoria não atribuída', () => {
    const csv = serializeTransactionsCsv([tx({ categoryName: null, accountName: null })])
    expect(csv).toBe('Data,Valor,Descrição,Categoria,Conta\n2026-07-20,-34.50,Supermercado,,')
  })

  it('escreve uma linha por transação', () => {
    const csv = serializeTransactionsCsv([tx(), tx({ description: 'Outra' })])
    expect(csv.split('\n')).toHaveLength(3)
  })
})
