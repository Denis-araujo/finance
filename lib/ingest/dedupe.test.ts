import { describe, it, expect } from 'vitest'
import { chaveDuplicata, filtrarDuplicatas, intervaloDeDatas } from './dedupe'
import type { LinhaImportada } from '../import/tipos'

function linha(overrides: Partial<LinhaImportada> = {}): LinhaImportada {
  return {
    data: overrides.data ?? new Date('2026-07-20'),
    valor: overrides.valor ?? 3450,
    descricao: overrides.descricao ?? 'Supermercado',
    tipo: overrides.tipo ?? 'DESPESA',
  }
}

describe('chaveDuplicata', () => {
  it('produz a mesma chave para os mesmos dados', () => {
    expect(chaveDuplicata(linha())).toBe(chaveDuplicata(linha()))
  })

  it('ignora diferença de maiúsculas e espaço na descrição', () => {
    expect(chaveDuplicata(linha({ descricao: '  SUPERMERCADO ' }))).toBe(
      chaveDuplicata(linha({ descricao: 'supermercado' })),
    )
  })

  it('distingue valores diferentes', () => {
    expect(chaveDuplicata(linha({ valor: 100 }))).not.toBe(chaveDuplicata(linha({ valor: 200 })))
  })

  it('distingue datas diferentes', () => {
    expect(chaveDuplicata(linha({ data: new Date('2026-07-20') }))).not.toBe(
      chaveDuplicata(linha({ data: new Date('2026-07-21') })),
    )
  })

  it('ignora hora, considerando só o dia', () => {
    expect(chaveDuplicata(linha({ data: new Date('2026-07-20T23:30:00Z') }))).toBe(
      chaveDuplicata(linha({ data: new Date('2026-07-20T00:00:00Z') })),
    )
  })
})

describe('filtrarDuplicatas', () => {
  it('sem existentes, mantém tudo', () => {
    const resultado = filtrarDuplicatas([linha()], [])
    expect(resultado.novas).toHaveLength(1)
    expect(resultado.duplicadas).toBe(0)
  })

  it('descarta linha que já existe', () => {
    const resultado = filtrarDuplicatas(
      [linha()],
      [{ data: new Date('2026-07-20'), valor: 3450, descricao: 'Supermercado' }],
    )
    expect(resultado.novas).toHaveLength(0)
    expect(resultado.duplicadas).toBe(1)
  })

  it('mantém linha parecida mas com valor diferente', () => {
    const resultado = filtrarDuplicatas(
      [linha({ valor: 3450 })],
      [{ data: new Date('2026-07-20'), valor: 9999, descricao: 'Supermercado' }],
    )
    expect(resultado.novas).toHaveLength(1)
    expect(resultado.duplicadas).toBe(0)
  })

  it('trata duas linhas idênticas dentro do mesmo arquivo como duplicata', () => {
    const resultado = filtrarDuplicatas([linha(), linha()], [])
    expect(resultado.novas).toHaveLength(1)
    expect(resultado.duplicadas).toBe(1)
  })
})

describe('intervaloDeDatas', () => {
  it('retorna null para lista vazia', () => {
    expect(intervaloDeDatas([])).toBeNull()
  })

  it('retorna a menor e a maior data', () => {
    const intervalo = intervaloDeDatas([
      linha({ data: new Date('2026-07-20') }),
      linha({ data: new Date('2026-07-01') }),
      linha({ data: new Date('2026-07-31') }),
    ])
    expect(intervalo).toEqual({ de: new Date('2026-07-01'), ate: new Date('2026-07-31') })
  })
})
