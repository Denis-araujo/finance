import { describe, it, expect } from 'vitest'
import {
  computeTotals,
  computeCategoryExpenseShares,
  isSameMonth,
  groupByDate,
  filterTransactions,
  FILTROS_VAZIOS,
  type TransacaoFiltravel,
} from './transactions'

function tx(overrides: Partial<TransacaoFiltravel> = {}): TransacaoFiltravel {
  return {
    id: overrides.id ?? 'tx1',
    descricao: overrides.descricao ?? 'Compra',
    valor: overrides.valor ?? 1000,
    data: overrides.data ?? new Date('2026-07-20'),
    tipo: overrides.tipo ?? 'DESPESA',
    categoryId: overrides.categoryId ?? null,
    accountId: overrides.accountId ?? null,
    creditCardId: overrides.creditCardId ?? null,
  }
}

describe('computeTotals', () => {
  it('soma receitas e despesas separadamente', () => {
    const totais = computeTotals([
      tx({ tipo: 'RECEITA', valor: 5000 }),
      tx({ tipo: 'DESPESA', valor: 2000 }),
      tx({ tipo: 'DESPESA', valor: 500 }),
    ])
    expect(totais).toEqual({ totalIn: 5000, totalOut: 2500, net: 2500 })
  })

  it('ignora transferências', () => {
    const totais = computeTotals([tx({ tipo: 'TRANSFERENCIA', valor: 9999 })])
    expect(totais).toEqual({ totalIn: 0, totalOut: 0, net: 0 })
  })

  it('retorna zero para lista vazia', () => {
    expect(computeTotals([])).toEqual({ totalIn: 0, totalOut: 0, net: 0 })
  })
})

describe('computeCategoryExpenseShares', () => {
  it('calcula o percentual de cada categoria sobre o total de despesas', () => {
    const resultado = computeCategoryExpenseShares([
      tx({ tipo: 'DESPESA', categoryId: 'cat-alimentacao', valor: 7500 }),
      tx({ tipo: 'DESPESA', categoryId: 'cat-transporte', valor: 2500 }),
    ])
    expect(resultado.get('cat-alimentacao')).toBe(75)
    expect(resultado.get('cat-transporte')).toBe(25)
  })

  it('ignora receitas no cálculo', () => {
    const resultado = computeCategoryExpenseShares([
      tx({ tipo: 'DESPESA', categoryId: 'cat-alimentacao', valor: 1000 }),
      tx({ tipo: 'RECEITA', categoryId: 'cat-salario', valor: 999_999 }),
    ])
    expect(resultado.get('cat-alimentacao')).toBe(100)
    expect(resultado.has('cat-salario')).toBe(false)
  })

  it('não inclui categoria sem nenhuma despesa', () => {
    const resultado = computeCategoryExpenseShares([
      tx({ tipo: 'DESPESA', categoryId: 'cat-alimentacao', valor: 1000 }),
    ])
    expect(resultado.has('cat-transporte')).toBe(false)
  })

  it('retorna mapa vazio para lista vazia', () => {
    expect(computeCategoryExpenseShares([]).size).toBe(0)
  })

  it('ignora transação sem categoria', () => {
    const resultado = computeCategoryExpenseShares([
      tx({ tipo: 'DESPESA', categoryId: null, valor: 1000 }),
    ])
    expect(resultado.size).toBe(0)
  })
})

describe('isSameMonth', () => {
  it('reconhece datas no mesmo mês e ano', () => {
    expect(isSameMonth(new Date('2026-07-05'), new Date('2026-07-20'))).toBe(true)
  })

  it('rejeita mês diferente', () => {
    expect(isSameMonth(new Date('2026-06-30'), new Date('2026-07-01'))).toBe(false)
  })

  it('rejeita ano diferente no mesmo mês', () => {
    expect(isSameMonth(new Date('2025-07-05'), new Date('2026-07-05'))).toBe(false)
  })
})

describe('groupByDate', () => {
  // Datas só-de-calendário ("YYYY-MM-DD") são sempre UTC — por isso `hoje`
  // também é construído assim, nunca com `new Date()` puro, senão a
  // comparação de dia depende do fuso horário de quem roda o teste.
  const hoje = new Date('2026-07-25')

  it('rotula o dia de hoje', () => {
    const grupos = groupByDate([tx({ data: new Date('2026-07-25') })], hoje)
    expect(grupos[0].dateLabel).toBe('Hoje')
  })

  it('rotula o dia anterior como Ontem', () => {
    const grupos = groupByDate([tx({ data: new Date('2026-07-24') })], hoje)
    expect(grupos[0].dateLabel).toBe('Ontem')
  })

  it('formata datas mais antigas por extenso', () => {
    const grupos = groupByDate([tx({ data: new Date('2026-07-10') })], hoje)
    expect(grupos[0].dateLabel).toBe('10 de julho')
  })

  it('inclui o ano quando é diferente do ano corrente', () => {
    const grupos = groupByDate([tx({ data: new Date('2025-12-24') })], hoje)
    expect(grupos[0].dateLabel).toBe('24 de dezembro de 2025')
  })

  it('agrupa transações do mesmo dia juntas', () => {
    const grupos = groupByDate(
      [
        tx({ id: 'a', data: new Date('2026-07-25') }),
        tx({ id: 'b', data: new Date('2026-07-25') }),
      ],
      hoje,
    )
    expect(grupos).toHaveLength(1)
    expect(grupos[0].items).toHaveLength(2)
  })

  it('ordena grupos do mais recente para o mais antigo', () => {
    const grupos = groupByDate(
      [tx({ data: new Date('2026-07-10') }), tx({ data: new Date('2026-07-25') })],
      hoje,
    )
    expect(grupos[0].dateLabel).toBe('Hoje')
    expect(grupos[1].dateLabel).toBe('10 de julho')
  })
})

describe('filterTransactions', () => {
  const base = [
    tx({
      id: 'a',
      descricao: 'Mercado Extra',
      categoryId: 'cat-alimentacao',
      accountId: 'acc-1',
      tipo: 'DESPESA',
    }),
    tx({
      id: 'b',
      descricao: 'Salário',
      categoryId: 'cat-salario',
      accountId: 'acc-1',
      tipo: 'RECEITA',
    }),
    tx({
      id: 'c',
      descricao: 'Uber',
      categoryId: 'cat-transporte',
      creditCardId: 'card-1',
      tipo: 'DESPESA',
    }),
  ]

  it('sem filtro retorna tudo', () => {
    expect(filterTransactions(base, FILTROS_VAZIOS)).toHaveLength(3)
  })

  it('filtra por busca na descrição, sem diferenciar maiúsculas', () => {
    const resultado = filterTransactions(base, { ...FILTROS_VAZIOS, busca: 'mercado' })
    expect(resultado.map((t) => t.id)).toEqual(['a'])
  })

  it('filtra por categoria', () => {
    const resultado = filterTransactions(base, {
      ...FILTROS_VAZIOS,
      categoryId: 'cat-transporte',
    })
    expect(resultado.map((t) => t.id)).toEqual(['c'])
  })

  it('filtra por tipo', () => {
    const resultado = filterTransactions(base, { ...FILTROS_VAZIOS, tipoTransacao: 'RECEITA' })
    expect(resultado.map((t) => t.id)).toEqual(['b'])
  })

  it('filtra por conta', () => {
    const resultado = filterTransactions(base, {
      ...FILTROS_VAZIOS,
      conta: { tipo: 'conta', accountId: 'acc-1', creditCardIds: [] },
    })
    expect(resultado.map((t) => t.id).sort()).toEqual(['a', 'b'])
  })

  it('filtrar por conta inclui as transações dos cartões dela', () => {
    const resultado = filterTransactions(base, {
      ...FILTROS_VAZIOS,
      conta: { tipo: 'conta', accountId: 'acc-1', creditCardIds: ['card-1'] },
    })
    expect(resultado.map((t) => t.id).sort()).toEqual(['a', 'b', 'c'])
  })

  it('filtra por cartão', () => {
    const resultado = filterTransactions(base, {
      ...FILTROS_VAZIOS,
      conta: { tipo: 'cartao', creditCardId: 'card-1' },
    })
    expect(resultado.map((t) => t.id)).toEqual(['c'])
  })

  it('combina múltiplos filtros', () => {
    const resultado = filterTransactions(base, {
      ...FILTROS_VAZIOS,
      tipoTransacao: 'DESPESA',
      conta: { tipo: 'conta', accountId: 'acc-1', creditCardIds: [] },
    })
    expect(resultado.map((t) => t.id)).toEqual(['a'])
  })

  describe('por período', () => {
    const porData = [
      tx({ id: 'antes', data: new Date('2026-07-01') }),
      tx({ id: 'meio', data: new Date('2026-07-15') }),
      tx({ id: 'depois', data: new Date('2026-07-31') }),
    ]

    it('filtra a partir de uma data de início', () => {
      const resultado = filterTransactions(porData, {
        ...FILTROS_VAZIOS,
        periodo: { inicio: new Date('2026-07-15'), fim: null },
      })
      expect(resultado.map((t) => t.id).sort()).toEqual(['depois', 'meio'])
    })

    it('filtra até uma data de fim', () => {
      const resultado = filterTransactions(porData, {
        ...FILTROS_VAZIOS,
        periodo: { inicio: null, fim: new Date('2026-07-15') },
      })
      expect(resultado.map((t) => t.id).sort()).toEqual(['antes', 'meio'])
    })

    it('filtra por um intervalo fechado', () => {
      const resultado = filterTransactions(porData, {
        ...FILTROS_VAZIOS,
        periodo: { inicio: new Date('2026-07-10'), fim: new Date('2026-07-20') },
      })
      expect(resultado.map((t) => t.id)).toEqual(['meio'])
    })

    it('sem período retorna tudo', () => {
      const resultado = filterTransactions(porData, FILTROS_VAZIOS)
      expect(resultado).toHaveLength(3)
    })
  })
})
