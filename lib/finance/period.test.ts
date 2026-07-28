import { describe, it, expect } from 'vitest'
import {
  startOfMonth,
  endOfMonth,
  previousMonth,
  lastNMonths,
  daysInMonth,
  monthLabel,
} from './period'

describe('startOfMonth', () => {
  it('devolve o dia 1 à meia-noite UTC', () => {
    expect(startOfMonth(new Date('2026-07-20T15:30:00Z'))).toEqual(new Date('2026-07-01T00:00:00Z'))
  })

  it('é idempotente sobre um início de mês', () => {
    const start = new Date('2026-07-01T00:00:00Z')
    expect(startOfMonth(start)).toEqual(start)
  })
})

describe('endOfMonth', () => {
  it('devolve o último instante do mês', () => {
    expect(endOfMonth(new Date('2026-07-05T00:00:00Z'))).toEqual(
      new Date('2026-07-31T23:59:59.999Z'),
    )
  })

  it('acerta fevereiro em ano bissexto', () => {
    expect(endOfMonth(new Date('2024-02-10T00:00:00Z'))).toEqual(
      new Date('2024-02-29T23:59:59.999Z'),
    )
  })

  it('acerta fevereiro em ano comum', () => {
    expect(endOfMonth(new Date('2026-02-10T00:00:00Z'))).toEqual(
      new Date('2026-02-28T23:59:59.999Z'),
    )
  })
})

describe('previousMonth', () => {
  it('volta um mês', () => {
    expect(previousMonth(new Date('2026-07-20T00:00:00Z'))).toEqual(
      new Date('2026-06-01T00:00:00Z'),
    )
  })

  it('atravessa a virada de ano', () => {
    expect(previousMonth(new Date('2026-01-15T00:00:00Z'))).toEqual(
      new Date('2025-12-01T00:00:00Z'),
    )
  })
})

describe('lastNMonths', () => {
  it('devolve n meses terminando no mês da referência, em ordem crescente', () => {
    const months = lastNMonths(new Date('2026-07-20T00:00:00Z'), 3)
    expect(months).toEqual([
      new Date('2026-05-01T00:00:00Z'),
      new Date('2026-06-01T00:00:00Z'),
      new Date('2026-07-01T00:00:00Z'),
    ])
  })

  it('atravessa a virada de ano', () => {
    const months = lastNMonths(new Date('2026-02-10T00:00:00Z'), 4)
    expect(months[0]).toEqual(new Date('2025-11-01T00:00:00Z'))
    expect(months[3]).toEqual(new Date('2026-02-01T00:00:00Z'))
  })

  it('n = 1 devolve só o mês corrente', () => {
    expect(lastNMonths(new Date('2026-07-20T00:00:00Z'), 1)).toEqual([
      new Date('2026-07-01T00:00:00Z'),
    ])
  })
})

describe('daysInMonth', () => {
  it('conta 31 em julho', () => {
    expect(daysInMonth(new Date('2026-07-10T00:00:00Z'))).toBe(31)
  })

  it('conta 30 em junho', () => {
    expect(daysInMonth(new Date('2026-06-10T00:00:00Z'))).toBe(30)
  })

  it('conta 29 em fevereiro bissexto', () => {
    expect(daysInMonth(new Date('2024-02-10T00:00:00Z'))).toBe(29)
  })
})

describe('monthLabel', () => {
  it('devolve o mês abreviado em pt-BR, sem ponto final', () => {
    expect(monthLabel(new Date('2026-07-01T00:00:00Z'))).toBe('jul')
  })

  it('formata em UTC, não no fuso local', () => {
    // Meia-noite UTC do dia 1 é ainda dia 30 do mês anterior no Brasil.
    // Com getters locais este teste devolveria "jun".
    expect(monthLabel(new Date('2026-07-01T00:00:00Z'))).toBe('jul')
  })
})
