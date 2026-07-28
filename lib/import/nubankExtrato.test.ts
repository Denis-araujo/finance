import { describe, it, expect } from 'vitest'
import { parseNubankExtrato, parseValorCsv } from './nubankExtrato'

const CABECALHO = 'Data,Valor,Identificador,Descrição'

describe('parseNubankExtrato', () => {
  it('rejeita arquivo vazio', () => {
    const resultado = parseNubankExtrato('')
    expect(resultado).toEqual({ ok: false, erro: 'O arquivo está vazio.' })
  })

  it('rejeita cabeçalho desconhecido', () => {
    const resultado = parseNubankExtrato('foo,bar,baz\n1,2,3')
    expect(resultado.ok).toBe(false)
  })

  it('aceita arquivo só com cabeçalho, sem linhas', () => {
    const resultado = parseNubankExtrato(CABECALHO)
    expect(resultado).toEqual({ ok: true, linhas: [], malformadas: 0 })
  })

  it('lê valor negativo como despesa, com valor positivo em centavos', () => {
    const resultado = parseNubankExtrato(
      `${CABECALHO}\n2026-07-20,"-34,50",abc-123,Supermercado`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(1)
    expect(resultado.linhas[0]).toEqual({
      data: new Date('2026-07-20'),
      valor: 3450,
      descricao: 'Supermercado',
      tipo: 'DESPESA',
    })
  })

  it('lê valor positivo como receita', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-07-01,"5000,00",abc,Salário`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0].tipo).toBe('RECEITA')
    expect(resultado.linhas[0].valor).toBe(500_000)
  })

  it('conta linha malformada e mantém as válidas', () => {
    const resultado = parseNubankExtrato(
      `${CABECALHO}\n2026-07-20,"-10,00",abc,Válida\nlinha quebrada\n2026-07-21,"-20,00",def,Também válida`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(2)
    expect(resultado.malformadas).toBe(1)
  })

  it('descarta linha com data inválida', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-13-45,"-10,00",abc,Data ruim`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(0)
    expect(resultado.malformadas).toBe(1)
  })

  it('descarta linha com valor não numérico', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-07-20,abc,xyz,Valor ruim`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.malformadas).toBe(1)
  })

  it('descarta linha de valor zero', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-07-20,"0,00",abc,Zerada`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.malformadas).toBe(1)
  })

  it('preserva vírgula dentro de descrição entre aspas', () => {
    const resultado = parseNubankExtrato(
      `${CABECALHO}\n2026-07-20,"-10,00",abc,"Loja, filial centro"`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0].descricao).toBe('Loja, filial centro')
  })

  it('ignora linhas em branco no fim do arquivo', () => {
    const resultado = parseNubankExtrato(`${CABECALHO}\n2026-07-20,"-10,00",abc,Compra\n\n`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(1)
    expect(resultado.malformadas).toBe(0)
  })

  it('tolera CRLF (arquivo salvo no Windows)', () => {
    const resultado = parseNubankExtrato(
      `${CABECALHO}\r\n2026-07-20,"-10,00",abc,Compra\r\n`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(1)
    expect(resultado.linhas[0].descricao).toBe('Compra')
  })
})

describe('parseValorCsv', () => {
  it('lê valor simples com vírgula decimal', () => {
    expect(parseValorCsv('14,00')).toBe(1400)
    expect(parseValorCsv('6,35')).toBe(635)
  })

  it('lê valor com separador de milhar (ponto)', () => {
    expect(parseValorCsv('2.816,09')).toBe(281609)
  })

  it('lê negativo com o sinal colado ao número', () => {
    expect(parseValorCsv('-153,22')).toBe(-15322)
  })

  it('lê negativo com espaço entre o sinal e o número (formato de estorno do Nubank)', () => {
    expect(parseValorCsv('- 2.816,09')).toBe(-281609)
  })

  it('rejeita formato com ponto decimal (não é mais o formato do arquivo)', () => {
    expect(parseValorCsv('34.50')).toBeNull()
  })

  it('rejeita texto não numérico', () => {
    expect(parseValorCsv('abc')).toBeNull()
  })

  it('rejeita string vazia', () => {
    expect(parseValorCsv('')).toBeNull()
    expect(parseValorCsv('   ')).toBeNull()
  })

  it('aceita valor inteiro, com ou sem separador de milhar', () => {
    expect(parseValorCsv('1.000')).toBe(100_000)
    expect(parseValorCsv('1000')).toBe(100_000)
  })
})
