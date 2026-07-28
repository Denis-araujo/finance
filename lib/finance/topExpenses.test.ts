import { describe, it, expect } from 'vitest'
import { topExpenses } from './topExpenses'
import type { TransactionKind } from './series'

interface Item {
  id: string
  amount: number
  kind: TransactionKind
}

function item(id: string, amount: number, kind: TransactionKind = 'DESPESA'): Item {
  return { id, amount, kind }
}

describe('topExpenses', () => {
  it('devolve lista vazia sem transações', () => {
    expect(topExpenses([], 5)).toEqual([])
  })

  it('ordena da maior despesa para a menor', () => {
    const resultado = topExpenses([item('a', 1_000), item('b', 9_000), item('c', 5_000)], 5)
    expect(resultado.map((i) => i.id)).toEqual(['b', 'c', 'a'])
  })

  it('limita ao número pedido', () => {
    const resultado = topExpenses([item('a', 1_000), item('b', 9_000), item('c', 5_000)], 2)
    expect(resultado.map((i) => i.id)).toEqual(['b', 'c'])
  })

  it('ignora receitas', () => {
    const resultado = topExpenses([item('a', 900_000, 'RECEITA'), item('b', 1_000)], 5)
    expect(resultado.map((i) => i.id)).toEqual(['b'])
  })

  it('não altera o array recebido', () => {
    const original = [item('a', 1_000), item('b', 9_000)]
    topExpenses(original, 5)
    expect(original.map((i) => i.id)).toEqual(['a', 'b'])
  })

  it('preserva os campos extras do item, sem precisar de outro lookup', () => {
    const resultado = topExpenses([{ id: 'a', amount: 1_000, kind: 'DESPESA' as const, desc: 'Uber' }], 5)
    expect(resultado[0].desc).toBe('Uber')
  })
})
