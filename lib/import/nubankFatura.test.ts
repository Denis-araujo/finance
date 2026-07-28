import { describe, it, expect } from 'vitest'
import { parseNubankFatura } from './nubankFatura'

const CABECALHO = 'date,title,amount'

describe('parseNubankFatura', () => {
  it('rejeita arquivo vazio', () => {
    const resultado = parseNubankFatura('')
    expect(resultado).toEqual({ ok: false, erro: 'O arquivo está vazio.' })
  })

  it('rejeita cabeçalho de extrato (arquivo trocado)', () => {
    const resultado = parseNubankFatura(
      'Data,Valor,Identificador,Descrição\n2026-07-20,"-1,00",a,b',
    )
    expect(resultado.ok).toBe(false)
  })

  it('lê valor positivo como despesa (débito na fatura)', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\n2026-07-20,Padaria,"34,50"`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0]).toEqual({
      data: new Date('2026-07-20'),
      valor: 3450,
      descricao: 'Padaria',
      tipo: 'DESPESA',
    })
  })

  it('lê valor negativo como receita (estorno)', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\n2026-07-22,Estorno Padaria,"-34,50"`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0].tipo).toBe('RECEITA')
    expect(resultado.linhas[0].valor).toBe(3450)
  })

  it('lê valor com separador de milhar e sinal separado por espaço (formato real de pagamento recebido)', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\n2026-06-30,Pagamento recebido,"- 2.816,09"`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0].tipo).toBe('RECEITA')
    expect(resultado.linhas[0].valor).toBe(281_609)
  })

  it('conta linha malformada e mantém as válidas', () => {
    const resultado = parseNubankFatura(
      `${CABECALHO}\n2026-07-20,Válida,"10,00"\nquebrada\n2026-07-21,Também válida,"20,00"`,
    )
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(2)
    expect(resultado.malformadas).toBe(1)
  })

  it('preserva vírgula dentro de título entre aspas', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\n2026-07-20,"Loja, centro","10,00"`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas[0].descricao).toBe('Loja, centro')
  })

  it('descarta linha de valor zero', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\n2026-07-20,Zerada,"0,00"`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.malformadas).toBe(1)
  })

  it('tolera CRLF', () => {
    const resultado = parseNubankFatura(`${CABECALHO}\r\n2026-07-20,Compra,"10,00"\r\n`)
    if (!resultado.ok) throw new Error('esperava sucesso')

    expect(resultado.linhas).toHaveLength(1)
  })
})
