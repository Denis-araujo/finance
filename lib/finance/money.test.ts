import { describe, it, expect } from 'vitest'
import {
  fromDecimal, toDecimal, parseMoney, formatMoney,
  addMoney, subtractMoney, sumMoney, multiplyMoney, splitInstallments,
} from './money'

describe('conversão', () => {
  it('converte decimal para centavos', () => {
    expect(fromDecimal(12.34)).toBe(1234)
    expect(fromDecimal(0.1)).toBe(10)
    expect(fromDecimal(0)).toBe(0)
  })

  it('arredonda meio centavo para cima', () => {
    expect(fromDecimal(0.005)).toBe(1)
  })

  it('converte centavos para decimal', () => {
    expect(toDecimal(1234)).toBe(12.34)
  })

  it('evita o erro clássico de ponto flutuante', () => {
    // 0.1 + 0.2 === 0.30000000000000004 em float
    expect(addMoney(fromDecimal(0.1), fromDecimal(0.2))).toBe(fromDecimal(0.3))
  })
})

describe('parseMoney', () => {
  it('lê formato brasileiro com separador de milhar', () => {
    expect(parseMoney('1.234,56', 'BRL')).toBe(123456)
  })

  it('lê formato brasileiro sem separador de milhar', () => {
    expect(parseMoney('12,34', 'BRL')).toBe(1234)
  })

  it('lê formato americano', () => {
    expect(parseMoney('1,234.56', 'USD')).toBe(123456)
  })

  it('ignora símbolo de moeda e espaços', () => {
    expect(parseMoney('R$ 1.234,56', 'BRL')).toBe(123456)
  })

  it('lê valor negativo', () => {
    expect(parseMoney('-12,34', 'BRL')).toBe(-1234)
  })

  it('lê inteiro sem casas decimais', () => {
    expect(parseMoney('1500', 'BRL')).toBe(150000)
  })

  it('retorna null para entrada inválida', () => {
    expect(parseMoney('abc', 'BRL')).toBeNull()
    expect(parseMoney('', 'BRL')).toBeNull()
  })
})

describe('formatMoney', () => {
  it('formata em reais', () => {
    //   é o espaço não-quebrável que o Intl insere
    expect(formatMoney(123456, 'BRL')).toBe('R$ 1.234,56')
  })

  it('formata zero', () => {
    expect(formatMoney(0, 'BRL')).toBe('R$ 0,00')
  })

  it('formata negativo', () => {
    expect(formatMoney(-1234, 'BRL')).toBe('-R$ 12,34')
  })
})

describe('aritmética', () => {
  it('soma e subtrai', () => {
    expect(addMoney(1000, 234)).toBe(1234)
    expect(subtractMoney(1000, 234)).toBe(766)
  })

  it('soma lista vazia como zero', () => {
    expect(sumMoney([])).toBe(0)
  })

  it('soma lista de valores', () => {
    expect(sumMoney([1000, 234, -100])).toBe(1134)
  })

  it('multiplica arredondando para o centavo mais próximo', () => {
    expect(multiplyMoney(1000, 0.155)).toBe(155)
    expect(multiplyMoney(333, 3)).toBe(999)
  })
})

describe('splitInstallments', () => {
  it('divide valor exato em parcelas iguais', () => {
    expect(splitInstallments(30000, 3)).toEqual([10000, 10000, 10000])
  })

  it('coloca o resto na primeira parcela', () => {
    // R$ 100,00 em 3x = 33,34 + 33,33 + 33,33
    expect(splitInstallments(10000, 3)).toEqual([3334, 3333, 3333])
  })

  it('a soma das parcelas é sempre igual ao total', () => {
    for (const total of [10000, 9999, 1, 123457]) {
      for (const count of [2, 3, 6, 7, 12]) {
        expect(sumMoney(splitInstallments(total, count))).toBe(total)
      }
    }
  })

  it('rejeita número de parcelas inválido', () => {
    expect(() => splitInstallments(10000, 0)).toThrow()
    expect(() => splitInstallments(10000, -1)).toThrow()
  })
})
