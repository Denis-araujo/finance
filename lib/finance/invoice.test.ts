import { describe, it, expect } from 'vitest'
import { currentInvoiceCycle, dayInMonth, daysUntil, type CreditCardInput } from './invoice'

function card(overrides: Partial<CreditCardInput> = {}): CreditCardInput {
  return {
    id: overrides.id ?? 'card-1',
    name: overrides.name ?? 'Cartão Nubank',
    limit: overrides.limit ?? 500_000,
    closingDay: overrides.closingDay ?? 20,
    dueDay: overrides.dueDay ?? 27,
  }
}

describe('dayInMonth', () => {
  it('devolve o dia pedido quando ele existe no mês', () => {
    expect(dayInMonth(2026, 6, 20)).toEqual(new Date('2026-07-20T00:00:00Z'))
  })

  it('limita ao último dia real do mês', () => {
    // Fevereiro de 2026 tem 28 dias; pedir 31 devolve 28.
    expect(dayInMonth(2026, 1, 31)).toEqual(new Date('2026-02-28T00:00:00Z'))
  })

  it('acerta fevereiro em ano bissexto', () => {
    expect(dayInMonth(2024, 1, 31)).toEqual(new Date('2024-02-29T00:00:00Z'))
  })

  it('atravessa a virada de ano com índice de mês fora da faixa', () => {
    expect(dayInMonth(2026, 12, 15)).toEqual(new Date('2027-01-15T00:00:00Z'))
  })
})

describe('currentInvoiceCycle', () => {
  it('antes do fechamento, a fatura fecha neste mês', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-07-10T00:00:00Z'))

    expect(ciclo.closesOn).toEqual(new Date('2026-07-20T00:00:00Z'))
    expect(ciclo.from).toEqual(new Date('2026-06-21T00:00:00Z'))
    expect(ciclo.dueOn).toEqual(new Date('2026-07-27T00:00:00Z'))
  })

  it('depois do fechamento, a fatura aberta fecha no mês seguinte', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-07-28T00:00:00Z'))

    expect(ciclo.from).toEqual(new Date('2026-07-21T00:00:00Z'))
    expect(ciclo.closesOn).toEqual(new Date('2026-08-20T00:00:00Z'))
    expect(ciclo.dueOn).toEqual(new Date('2026-08-27T00:00:00Z'))
  })

  it('no próprio dia do fechamento, a fatura ainda é a que fecha hoje', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-07-20T00:00:00Z'))
    expect(ciclo.closesOn).toEqual(new Date('2026-07-20T00:00:00Z'))
  })

  it('vencimento antes do fechamento cai no mês seguinte ao fechamento', () => {
    // Fecha dia 28, vence dia 5: a fatura que fecha em 28/jul vence em 5/ago.
    const ciclo = currentInvoiceCycle(
      card({ closingDay: 28, dueDay: 5 }),
      new Date('2026-07-10T00:00:00Z'),
    )

    expect(ciclo.closesOn).toEqual(new Date('2026-07-28T00:00:00Z'))
    expect(ciclo.dueOn).toEqual(new Date('2026-08-05T00:00:00Z'))
  })

  it('fechamento dia 31 cai no último dia real de fevereiro', () => {
    const ciclo = currentInvoiceCycle(
      card({ closingDay: 31, dueDay: 10 }),
      new Date('2026-02-10T00:00:00Z'),
    )

    expect(ciclo.closesOn).toEqual(new Date('2026-02-28T00:00:00Z'))
  })

  it('atravessa a virada de ano', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-12-28T00:00:00Z'))

    expect(ciclo.closesOn).toEqual(new Date('2027-01-20T00:00:00Z'))
    expect(ciclo.dueOn).toEqual(new Date('2027-01-27T00:00:00Z'))
  })

  it('a janela começa no dia seguinte ao fechamento anterior', () => {
    const ciclo = currentInvoiceCycle(card(), new Date('2026-07-10T00:00:00Z'))
    // Fechou em 20/jun, então a janela começa em 21/jun.
    expect(ciclo.from).toEqual(new Date('2026-06-21T00:00:00Z'))
  })
})

describe('daysUntil', () => {
  it('conta os dias que faltam', () => {
    expect(daysUntil(new Date('2026-07-27T00:00:00Z'), new Date('2026-07-20T00:00:00Z'))).toBe(7)
  })

  it('devolve 0 no próprio dia', () => {
    expect(daysUntil(new Date('2026-07-20T00:00:00Z'), new Date('2026-07-20T00:00:00Z'))).toBe(0)
  })

  it('devolve negativo para data passada', () => {
    expect(daysUntil(new Date('2026-07-18T00:00:00Z'), new Date('2026-07-20T00:00:00Z'))).toBe(-2)
  })
})
