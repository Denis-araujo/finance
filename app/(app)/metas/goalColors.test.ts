import { describe, it, expect } from 'vitest'
import { goalColor } from './goalColors'

describe('goalColor', () => {
  it('devolve sempre a mesma cor para o mesmo id', () => {
    expect(goalColor('goal-abc')).toBe(goalColor('goal-abc'))
  })

  it('devolve uma cor da paleta', () => {
    expect(goalColor('goal-abc')).toMatch(/^oklch\(/)
  })

  it('distribui ids diferentes por cores diferentes', () => {
    const cores = new Set(['a', 'b', 'c', 'd'].map(goalColor))

    expect(cores.size).toBeGreaterThan(1)
  })

  it('não quebra com id vazio', () => {
    expect(goalColor('')).toMatch(/^oklch\(/)
  })
})
