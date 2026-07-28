import { describe, it, expect } from 'vitest'
import { parseInstallmentLabel } from './parcelamento'

describe('parseInstallmentLabel', () => {
  it('lê o formato real do Nubank', () => {
    expect(parseInstallmentLabel('Shopee *Webcontinental - Parcela 2/5')).toEqual({
      cleanDescription: 'Shopee *Webcontinental',
      current: 2,
      total: 5,
    })
  })

  it('lê parcelamento longo', () => {
    expect(parseInstallmentLabel('Smiles Club Smiles - Parcela 6/12')).toEqual({
      cleanDescription: 'Smiles Club Smiles',
      current: 6,
      total: 12,
    })
  })

  it('lê a primeira parcela', () => {
    const result = parseInstallmentLabel('Drog Ultra Popular - Parcela 1/2')
    expect(result?.current).toBe(1)
    expect(result?.total).toBe(2)
  })

  it('devolve null para descrição sem parcelamento', () => {
    expect(parseInstallmentLabel('Mercadinho Sao Luiz')).toBeNull()
  })

  it('devolve null para descrição vazia', () => {
    expect(parseInstallmentLabel('')).toBeNull()
  })

  it('devolve null quando não sobra descrição além do rótulo', () => {
    expect(parseInstallmentLabel('- Parcela 2/5')).toBeNull()
  })

  it('devolve null para total de 1 parcela (não é parcelamento)', () => {
    expect(parseInstallmentLabel('Loja - Parcela 1/1')).toBeNull()
  })

  it('devolve null quando a parcela atual passa do total', () => {
    expect(parseInstallmentLabel('Loja - Parcela 7/5')).toBeNull()
  })

  it('devolve null para parcela zero', () => {
    expect(parseInstallmentLabel('Loja - Parcela 0/5')).toBeNull()
  })

  it('tolera variação de caixa e espaçamento', () => {
    expect(parseInstallmentLabel('Loja   -   parcela 2/4')).toEqual({
      cleanDescription: 'Loja',
      current: 2,
      total: 4,
    })
  })

  it('preserva hífen que faz parte do nome da loja', () => {
    expect(parseInstallmentLabel('Casa-Grande Móveis - Parcela 3/6')).toEqual({
      cleanDescription: 'Casa-Grande Móveis',
      current: 3,
      total: 6,
    })
  })
})
