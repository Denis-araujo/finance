import { describe, it, expect } from 'vitest'
import { cardInsights } from './cards'
import type { CardInsightInput } from './types'

const HOJE = new Date('2026-08-03T00:00:00Z')

function card(overrides: Partial<CardInsightInput> = {}): CardInsightInput {
  return {
    cardName: overrides.cardName ?? 'Nubank',
    usagePct: overrides.usagePct ?? 20,
    available: overrides.available ?? 400_000,
    dueOn: overrides.dueOn ?? new Date('2026-08-25T00:00:00Z'),
  }
}

function byId(cards: CardInsightInput[], id: string) {
  return cardInsights(cards, HOJE, 'BRL').find((insight) => insight.id === id)
}

describe('cardInsights', () => {
  it('devolve vazio sem cartões', () => {
    expect(cardInsights([], HOJE, 'BRL')).toEqual([])
  })

  // Borda de baixo do limiar de 50%.
  it('em 49% diz que está folgado', () => {
    expect(byId([card({ usagePct: 49 })], 'card-limite-alto')).toBeUndefined()

    const folgado = byId([card({ cardName: 'Itaú', usagePct: 49 })], 'card-limite-folgado')
    expect(folgado?.tone).toBe('positivo')
    expect(folgado?.text).toContain('Itaú')
    expect(folgado?.text).toContain('49%')
  })

  // Borda de cima do mesmo limiar.
  it('em 50% alerta', () => {
    const alto = byId([card({ cardName: 'Nubank', usagePct: 50 })], 'card-limite-alto')

    expect(alto?.tone).toBe('atencao')
    expect(alto?.text).toContain('Nubank')
    expect(alto?.text).toContain('50%')
    expect(byId([card({ usagePct: 50 })], 'card-limite-folgado')).toBeUndefined()
  })

  it('aponta o cartão com mais limite disponível', () => {
    const folga = byId(
      [
        card({ cardName: 'Nubank', available: 100_000 }),
        card({ cardName: 'Itaú', available: 700_000 }),
      ],
      'card-folga',
    )

    expect(folga?.tone).toBe('neutro')
    expect(folga?.text).toContain('Itaú')
    expect(folga?.text).toContain('7.000,00')
  })

  // Com um cartão só não há o que comparar — o superlativo repetiria a
  // frase de card-limite-alto/card-limite-folgado sem dizer nada novo.
  it('com um cartão só, não aponta folga', () => {
    expect(byId([card()], 'card-folga')).toBeUndefined()
  })

  // available não é travado em zero: com todos os cartões estourados, o
  // "mais folgado" ainda seria negativo — "-R$ 200,00 de limite disponível"
  // não é uma frase que ajuda ninguém.
  it('com todos os cartões estourados, não aponta folga', () => {
    const cards = [
      card({ cardName: 'Nubank', available: -20_000 }),
      card({ cardName: 'Itaú', available: -5_000 }),
    ]

    expect(byId(cards, 'card-folga')).toBeUndefined()
  })

  // Borda de cima da janela de 5 dias.
  it('avisa da fatura que vence em 5 dias', () => {
    const fatura = byId(
      [card({ cardName: 'Nubank', dueOn: new Date('2026-08-08T00:00:00Z') })],
      'card-fatura-proxima',
    )

    expect(fatura?.tone).toBe('atencao')
    expect(fatura?.text).toContain('5 dias')
  })

  // Borda de fora da mesma janela.
  it('não avisa da fatura que vence em 6 dias', () => {
    expect(
      byId([card({ dueOn: new Date('2026-08-09T00:00:00Z') })], 'card-fatura-proxima'),
    ).toBeUndefined()
  })

  it('escreve hoje e amanhã por extenso', () => {
    expect(byId([card({ dueOn: HOJE })], 'card-fatura-proxima')?.text).toContain('vence hoje')
    expect(
      byId([card({ dueOn: new Date('2026-08-04T00:00:00Z') })], 'card-fatura-proxima')?.text,
    ).toContain('vence amanhã')
  })

  it('ignora fatura já vencida', () => {
    expect(
      byId([card({ dueOn: new Date('2026-08-01T00:00:00Z') })], 'card-fatura-proxima'),
    ).toBeUndefined()
  })

  it('aparece em cartões e no norte', () => {
    const [insight] = cardInsights([card()], HOJE, 'BRL')

    expect(insight.surfaces).toEqual(['cartoes', 'norte'])
  })

  it('com uma fatura vencida e outra dentro da janela, avisa sobre a que ainda falta', () => {
    const fatura = byId(
      [
        card({ cardName: 'Nubank', dueOn: new Date('2026-08-01T00:00:00Z') }), // vencida
        card({ cardName: 'Itaú', dueOn: new Date('2026-08-06T00:00:00Z') }), // 3 dias
      ],
      'card-fatura-proxima',
    )

    expect(fatura?.tone).toBe('atencao')
    expect(fatura?.text).toContain('Itaú')
    expect(fatura?.text).toContain('3 dias')
  })

  it('com duas faturas dentro da janela em datas diferentes, avisa sobre a que vence primeiro', () => {
    const fatura = byId(
      [
        card({ cardName: 'Nubank', dueOn: new Date('2026-08-06T00:00:00Z') }), // 3 dias
        card({ cardName: 'Itaú', dueOn: new Date('2026-08-07T00:00:00Z') }), // 4 dias
      ],
      'card-fatura-proxima',
    )

    expect(fatura?.tone).toBe('atencao')
    expect(fatura?.text).toContain('Nubank')
    expect(fatura?.text).toContain('3 dias')
  })

  it('com todas as faturas vencidas, não gera insight de fatura (mas mantém limite e folga)', () => {
    const cards = [
      card({ cardName: 'Nubank', dueOn: new Date('2026-08-01T00:00:00Z') }),
      card({ cardName: 'Itaú', dueOn: new Date('2026-07-31T00:00:00Z') }),
    ]

    expect(byId(cards, 'card-fatura-proxima')).toBeUndefined()

    // Mas mantém os insights de limite e folga
    expect(byId(cards, 'card-limite-folgado')).toBeDefined()
    expect(byId(cards, 'card-folga')).toBeDefined()
  })
})
