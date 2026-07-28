import { describe, it, expect } from 'vitest'
import { compareCategories, computeCategoryEvolution, UNCATEGORIZED } from './categoryStats'
import type { AggregableTransaction } from './series'

function tx(overrides: Partial<AggregableTransaction> = {}): AggregableTransaction {
  return {
    date: overrides.date ?? new Date('2026-07-10T00:00:00Z'),
    amount: overrides.amount ?? 10_000,
    kind: overrides.kind ?? 'DESPESA',
    categoryId: overrides.categoryId !== undefined ? overrides.categoryId : 'cat-1',
  }
}

describe('compareCategories', () => {
  it('devolve lista vazia sem transações', () => {
    expect(compareCategories([], [])).toEqual([])
  })

  it('agrupa despesas por categoria e ordena da maior para a menor', () => {
    const rows = compareCategories(
      [
        tx({ categoryId: 'cat-a', amount: 3_000 }),
        tx({ categoryId: 'cat-b', amount: 9_000 }),
        tx({ categoryId: 'cat-a', amount: 1_000 }),
      ],
      [],
    )

    expect(rows.map((l) => l.categoryId)).toEqual(['cat-b', 'cat-a'])
    expect(rows[0].amount).toBe(9_000)
    expect(rows[1].amount).toBe(4_000)
  })

  it('ignora receitas', () => {
    const rows = compareCategories(
      [tx({ kind: 'RECEITA', amount: 90_000 }), tx({ categoryId: 'cat-a', amount: 1_000 })],
      [],
    )

    expect(rows).toHaveLength(1)
    expect(rows[0].amount).toBe(1_000)
  })

  it('agrupa despesas sem categoria sob a chave UNCATEGORIZED, em vez de descartá-las', () => {
    // Categoria deletada deixa a transação órfã (categoryId: null, schema
    // com onDelete: SetNull). Descartar essas transações aqui faria o total
    // de despesas (computeTotals, sem este filtro) parar de bater com a
    // soma das barras por categoria.
    const rows = compareCategories(
      [tx({ categoryId: null, amount: 90_000 }), tx({ categoryId: 'cat-a', amount: 1_000 })],
      [],
    )

    expect(rows).toHaveLength(2)
    const uncategorized = rows.find((row) => row.categoryId === UNCATEGORIZED)
    expect(uncategorized?.amount).toBe(90_000)

    // A reconciliação: a soma de todas as linhas cobre o total de despesas.
    const total = rows.reduce((sum, row) => sum + row.amount, 0)
    expect(total).toBe(91_000)
  })

  it('não lista categoria que só existiu no mês anterior', () => {
    // O bloco chama-se "Distribuição por categoria" e distribui o gasto
    // deste mês; categoria zerada agora só poluiria a lista.
    const rows = compareCategories([], [tx({ categoryId: 'cat-a', amount: 5_000 })])
    expect(rows).toEqual([])
  })

  it('escala barra e marcador pelo maior valor entre os dois meses', () => {
    const rows = compareCategories(
      [tx({ categoryId: 'cat-a', amount: 5_000 })],
      [tx({ categoryId: 'cat-a', amount: 10_000 })],
    )

    // A escala comum é 10.000 (o maior dos dois), então a barra atual fica
    // em 50% e o marcador do mês anterior em 100%.
    expect(rows[0].barPct).toBe(50)
    expect(rows[0].previousMarkerPct).toBe(100)
  })

  it('calcula a variação percentual contra o mês anterior', () => {
    const rows = compareCategories(
      [tx({ categoryId: 'cat-a', amount: 15_000 })],
      [tx({ categoryId: 'cat-a', amount: 10_000 })],
    )
    expect(rows[0].deltaPct).toBe(50)
  })

  it('devolve deltaPct nulo quando o mês anterior foi zero', () => {
    const rows = compareCategories([tx({ categoryId: 'cat-a', amount: 15_000 })], [])
    expect(rows[0].deltaPct).toBeNull()
  })

  it('marca atenção quando a despesa cresceu 30% ou mais', () => {
    const rows = compareCategories(
      [tx({ categoryId: 'cat-a', amount: 13_000 })],
      [tx({ categoryId: 'cat-a', amount: 10_000 })],
    )
    expect(rows[0].needsAttention).toBe(true)
  })

  it('não marca atenção com crescimento abaixo de 30%', () => {
    const rows = compareCategories(
      [tx({ categoryId: 'cat-a', amount: 12_900 })],
      [tx({ categoryId: 'cat-a', amount: 10_000 })],
    )
    expect(rows[0].needsAttention).toBe(false)
  })

  it('não marca atenção em categoria nova, mesmo com valor alto', () => {
    // Sem esta regra toda categoria estreante nasceria em "atenção", e o
    // usuário aprenderia a ignorar o aviso.
    const rows = compareCategories([tx({ categoryId: 'cat-nova', amount: 900_000 })], [])
    expect(rows[0].needsAttention).toBe(false)
  })
})

describe('computeCategoryEvolution', () => {
  it('inclui categoria que existe só no mês anterior', () => {
    // Diferente de compareCategories: esta é a tabela "Mês passado / Este
    // mês", onde ter parado de gastar numa categoria é a informação.
    const rows = computeCategoryEvolution([], [tx({ categoryId: 'cat-a', amount: 5_000 })])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual({
      categoryId: 'cat-a',
      previous: 5_000,
      current: 0,
      deltaPct: -100,
    })
  })

  it('inclui categoria que existe só no mês corrente', () => {
    const rows = computeCategoryEvolution([tx({ categoryId: 'cat-a', amount: 5_000 })], [])
    expect(rows[0]).toEqual({
      categoryId: 'cat-a',
      previous: 0,
      current: 5_000,
      deltaPct: null,
    })
  })

  it('ordena pelo valor do mês corrente, decrescente', () => {
    const rows = computeCategoryEvolution(
      [
        tx({ categoryId: 'cat-a', amount: 1_000 }),
        tx({ categoryId: 'cat-b', amount: 8_000 }),
      ],
      [],
    )
    expect(rows.map((l) => l.categoryId)).toEqual(['cat-b', 'cat-a'])
  })

  it('devolve lista vazia sem transações', () => {
    expect(computeCategoryEvolution([], [])).toEqual([])
  })

  it('agrupa despesas sem categoria sob a chave UNCATEGORIZED, em vez de descartá-las', () => {
    const rows = computeCategoryEvolution(
      [tx({ categoryId: null, amount: 90_000 }), tx({ categoryId: 'cat-a', amount: 1_000 })],
      [],
    )

    expect(rows).toHaveLength(2)
    const uncategorized = rows.find((row) => row.categoryId === UNCATEGORIZED)
    expect(uncategorized?.current).toBe(90_000)

    const total = rows.reduce((sum, row) => sum + row.current, 0)
    expect(total).toBe(91_000)
  })
})
