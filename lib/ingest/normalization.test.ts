import { describe, it, expect } from 'vitest'
import { normalizeMerchantKey } from './normalization'

describe('normalizeMerchantKey', () => {
  it.each([
    // formato presumido — confirmar com export real (ver spec Fase 1 §6)
    ['IFD*IFOOD', 'ifood'],
    ['PAG*IFOOD', 'ifood'],
    ['PG *IFOOD', 'ifood'],
    ['Compra no débito - IFD*IFOOD', 'ifood'],
    ['UBER EATS', 'uber eats'],
    ['UBER *TRIP', 'uber trip'],
    ['Uber', 'uber'],
    ['IFOOD *RESTAURANTE X', 'ifood restaurante x'],
    ['Padaria São José SP', 'padaria sao jose'],
    [
      'Transferência enviada pelo Pix - Fulano de Tal - •••.123.456-•• - BANCO X (0001) Agência: 1 Conta: 2-3',
      'fulano de tal',
    ],
    ['Transferência recebida pelo Pix - Fulano de Tal - •••.123.456-•• - BANCO X', 'fulano de tal'],
    ['NETFLIX.COM', 'netflix com'],
    ['Supermercado 0423', 'supermercado'],
    ['99FOOD', '99food'],
    ['99 POP', '99 pop'],
    ['99 TAXI', '99 taxi'],
    ['1001 Noites', '1001 noites'],
    ['Posto 7 SP', 'posto 7'],
    ['Pedido 123 Loja', 'pedido 123 loja'], // número curto (<4 dígitos) é mantido
    ['Loja RIO DE JAN', 'loja rio de jan'], // cidade truncada NÃO é removida (spec §5.2 passo 4)
  ])('%s → %s', (entrada, esperado) => {
    expect(normalizeMerchantKey(entrada)).toBe(esperado)
  })

  it.each(['***', '12345', '99', '   ', '🍕🍕', '- -'])('%j → null', (entrada) => {
    expect(normalizeMerchantKey(entrada)).toBeNull()
  })

  it('caixa e acento não mudam a chave (Review Focus 1)', () => {
    expect(normalizeMerchantKey('compra no débito - ifd*ifood')).toBe('ifood')
    expect(normalizeMerchantKey('Compra no debito - IFD*IFOOD')).toBe('ifood')
  })

  it('UF em minúsculas é removida igual (Review Focus 2)', () => {
    expect(normalizeMerchantKey('padaria sao jose sp')).toBe('padaria sao jose')
  })

  it('não junta estabelecimentos diferentes (anti-objetivo)', () => {
    expect(normalizeMerchantKey('UBER')).not.toBe(normalizeMerchantKey('UBER EATS'))
    expect(normalizeMerchantKey('IFOOD')).not.toBe(normalizeMerchantKey('IFOOD MERCADO'))
    expect(normalizeMerchantKey('BAR 28')).not.toBe(normalizeMerchantKey('BAR 34'))
  })

  it('prefixo fora da lista fechada não é removido', () => {
    expect(normalizeMerchantKey('PICPAY*LOJA')).toBe('picpay loja')
  })

  it('separador " - " fora de Pix/transferência é mantido', () => {
    expect(normalizeMerchantKey('Casa - Grande Móveis')).toBe('casa grande moveis')
  })
})
