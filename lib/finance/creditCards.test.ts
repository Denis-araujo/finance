import { describe, it, expect } from 'vitest'
import { computeCardSummary, computeCardsOverview, type CardTransaction } from './creditCards'
import type { CreditCardInput } from './invoice'

const TODAY = new Date('2026-07-10T00:00:00Z')

function card(overrides: Partial<CreditCardInput> = {}): CreditCardInput {
  return {
    id: overrides.id ?? 'card-1',
    name: overrides.name ?? 'Cartão Nubank',
    limit: overrides.limit ?? 100_000,
    closingDay: overrides.closingDay ?? 20,
    dueDay: overrides.dueDay ?? 27,
  }
}

function tx(overrides: Partial<CardTransaction> = {}): CardTransaction {
  return {
    creditCardId: overrides.creditCardId ?? 'card-1',
    date: overrides.date ?? new Date('2026-07-05T00:00:00Z'),
    amount: overrides.amount ?? 10_000,
    kind: overrides.kind ?? 'DESPESA',
  }
}

describe('computeCardSummary', () => {
  it('devolve fatura zerada sem transações', () => {
    const summary = computeCardSummary(card(), [], TODAY)

    expect(summary.invoiceTotal).toBe(0)
    expect(summary.usagePct).toBe(0)
    expect(summary.available).toBe(100_000)
    expect(summary.needsAttention).toBe(false)
  })

  it('soma as despesas da janela', () => {
    const summary = computeCardSummary(card(), [tx({ amount: 30_000 }), tx({ amount: 5_000 })], TODAY)
    expect(summary.invoiceTotal).toBe(35_000)
  })

  it('estorno (RECEITA) reduz a fatura', () => {
    const summary = computeCardSummary(
      card(),
      [tx({ amount: 30_000 }), tx({ amount: 10_000, kind: 'RECEITA' })],
      TODAY,
    )
    expect(summary.invoiceTotal).toBe(20_000)
  })

  it('ignora TRANSFERENCIA', () => {
    const summary = computeCardSummary(card(), [tx({ amount: 50_000, kind: 'TRANSFERENCIA' })], TODAY)
    expect(summary.invoiceTotal).toBe(0)
  })

  it('ignora transação de outro cartão', () => {
    const summary = computeCardSummary(card(), [tx({ creditCardId: 'card-2', amount: 90_000 })], TODAY)
    expect(summary.invoiceTotal).toBe(0)
  })

  it('ignora transação anterior à janela', () => {
    // A janela começa em 21/jun; 15/jun ficou na fatura anterior.
    const summary = computeCardSummary(
      card(),
      [tx({ date: new Date('2026-06-15T00:00:00Z'), amount: 90_000 })],
      TODAY,
    )
    expect(summary.invoiceTotal).toBe(0)
  })

  it('inclui transação exatamente no dia do fechamento', () => {
    const summary = computeCardSummary(
      card(),
      [tx({ date: new Date('2026-07-20T00:00:00Z'), amount: 7_000 })],
      TODAY,
    )
    expect(summary.invoiceTotal).toBe(7_000)
  })

  it('calcula percentual de uso e disponível', () => {
    const summary = computeCardSummary(card({ limit: 100_000 }), [tx({ amount: 25_000 })], TODAY)

    expect(summary.usagePct).toBe(25)
    expect(summary.available).toBe(75_000)
  })

  it('liga a atenção em exatamente 80% do limite', () => {
    const summary = computeCardSummary(card({ limit: 100_000 }), [tx({ amount: 80_000 })], TODAY)
    expect(summary.needsAttention).toBe(true)
  })

  it('não liga a atenção em 79%', () => {
    const summary = computeCardSummary(card({ limit: 100_000 }), [tx({ amount: 79_000 })], TODAY)
    expect(summary.needsAttention).toBe(false)
  })

  it('não divide por zero quando o limite é zero', () => {
    const summary = computeCardSummary(card({ limit: 0 }), [tx({ amount: 5_000 })], TODAY)

    expect(summary.usagePct).toBe(0)
    expect(Number.isNaN(summary.usagePct)).toBe(false)
  })

  it('não devolve percentual negativo quando a fatura fica negativa', () => {
    // Estorno maior que os gastos: não se deve nada, então 0% usado.
    const summary = computeCardSummary(
      card({ limit: 100_000 }),
      [tx({ amount: 5_000 }), tx({ amount: 20_000, kind: 'RECEITA' })],
      TODAY,
    )

    expect(summary.invoiceTotal).toBe(-15_000)
    expect(summary.usagePct).toBe(0)
  })
})

describe('computeCardsOverview', () => {
  it('devolve tudo zerado sem cartões', () => {
    expect(computeCardsOverview([], 0)).toEqual({
      totalInvoices: 0,
      totalAvailable: 0,
      totalCommitted: 0,
      nextDue: null,
    })
  })

  it('soma faturas e limite disponível de todos os cartões', () => {
    const a = computeCardSummary(card({ id: 'a', limit: 100_000 }), [tx({ creditCardId: 'a', amount: 30_000 })], TODAY)
    const b = computeCardSummary(card({ id: 'b', limit: 200_000 }), [tx({ creditCardId: 'b', amount: 50_000 })], TODAY)

    const overview = computeCardsOverview([a, b], 0)

    expect(overview.totalInvoices).toBe(80_000)
    expect(overview.totalAvailable).toBe(220_000)
  })

  it('escolhe o vencimento mais próximo', () => {
    const early = computeCardSummary(card({ id: 'early', dueDay: 5, closingDay: 1 }), [], TODAY)
    const late = computeCardSummary(card({ id: 'late', dueDay: 27, closingDay: 20 }), [], TODAY)

    const overview = computeCardsOverview([late, early], 0)

    expect(overview.nextDue?.cardId).toBe('late')
  })

  it('repassa o valor comprometido em parcelas', () => {
    expect(computeCardsOverview([], 45_000).totalCommitted).toBe(45_000)
  })
})
