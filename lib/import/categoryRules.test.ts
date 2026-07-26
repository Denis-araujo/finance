import { describe, it, expect } from 'vitest'
import { matchRule, matchRuleDoTipo, type RegraAplicavel } from './categoryRules'

function regra(overrides: Partial<RegraAplicavel> = {}): RegraAplicavel {
  return {
    padraoDescricao: overrides.padraoDescricao ?? 'uber',
    categoryId: overrides.categoryId ?? 'cat-transporte',
    ativa: overrides.ativa ?? true,
  }
}

describe('matchRule', () => {
  it('retorna null quando não há regras', () => {
    expect(matchRule('Qualquer coisa', [])).toBeNull()
  })

  it('retorna null quando nenhuma regra casa', () => {
    expect(matchRule('Padaria', [regra()])).toBeNull()
  })

  it('casa por conter, não por igualdade exata', () => {
    expect(matchRule('UBER *TRIP 123', [regra()])).toBe('cat-transporte')
  })

  it('ignora diferença de maiúsculas nos dois lados', () => {
    expect(matchRule('uber trip', [regra({ padraoDescricao: 'UBER' })])).toBe('cat-transporte')
  })

  it('ignora regra inativa', () => {
    expect(matchRule('UBER TRIP', [regra({ ativa: false })])).toBeNull()
  })

  it('resolve conflito pelo padrão mais específico (mais longo)', () => {
    const resultado = matchRule('UBER EATS PEDIDO', [
      regra({ padraoDescricao: 'uber', categoryId: 'cat-transporte' }),
      regra({ padraoDescricao: 'uber eats', categoryId: 'cat-alimentacao' }),
    ])
    expect(resultado).toBe('cat-alimentacao')
  })

  it('a ordem das regras na lista não muda o vencedor', () => {
    const resultado = matchRule('UBER EATS PEDIDO', [
      regra({ padraoDescricao: 'uber eats', categoryId: 'cat-alimentacao' }),
      regra({ padraoDescricao: 'uber', categoryId: 'cat-transporte' }),
    ])
    expect(resultado).toBe('cat-alimentacao')
  })

  it('regra inativa não vence mesmo sendo mais específica', () => {
    const resultado = matchRule('UBER EATS', [
      regra({ padraoDescricao: 'uber', categoryId: 'cat-transporte' }),
      regra({ padraoDescricao: 'uber eats', categoryId: 'cat-alimentacao', ativa: false }),
    ])
    expect(resultado).toBe('cat-transporte')
  })

  it('ignora espaço em volta do padrão', () => {
    expect(matchRule('UBER TRIP', [regra({ padraoDescricao: '  uber  ' })])).toBe('cat-transporte')
  })

  it('ignora padrão vazio, que casaria com tudo', () => {
    expect(matchRule('Padaria', [regra({ padraoDescricao: '   ' })])).toBeNull()
  })
})

describe('matchRuleDoTipo', () => {
  it('considera só regras cuja categoria tem o mesmo tipo da linha', () => {
    const regraDespesa = { ...regra({ padraoDescricao: 'netflix', categoryId: 'cat-lazer' }), tipoCategoria: 'DESPESA' as const }
    const regraReceita = { ...regra({ padraoDescricao: 'netflix', categoryId: 'cat-estorno' }), tipoCategoria: 'RECEITA' as const }

    // Uma linha de estorno "NETFLIX ESTORNO" parseia como RECEITA — a regra
    // de DESPESA não pode ser aplicada a ela, mesmo casando pelo texto.
    const resultado = matchRuleDoTipo('NETFLIX ESTORNO', 'RECEITA', [regraDespesa, regraReceita])

    expect(resultado).toBe('cat-estorno')
  })

  it('retorna null quando só existe regra do tipo oposto', () => {
    const regraDespesa = { ...regra({ padraoDescricao: 'netflix', categoryId: 'cat-lazer' }), tipoCategoria: 'DESPESA' as const }

    const resultado = matchRuleDoTipo('NETFLIX ESTORNO', 'RECEITA', [regraDespesa])

    expect(resultado).toBeNull()
  })

  it('casa normalmente quando a única regra já é do tipo certo', () => {
    const regraDespesa = { ...regra({ padraoDescricao: 'netflix', categoryId: 'cat-lazer' }), tipoCategoria: 'DESPESA' as const }

    const resultado = matchRuleDoTipo('NETFLIX MENSALIDADE', 'DESPESA', [regraDespesa])

    expect(resultado).toBe('cat-lazer')
  })
})
