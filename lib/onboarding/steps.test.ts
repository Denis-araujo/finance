import { describe, it, expect } from 'vitest'
import {
  proximoPasso,
  passoAnterior,
  indiceDoPasso,
  PASSOS,
  type EstadoOnboarding,
} from './steps'

const comSalario: EstadoOnboarding = { recebeSalarioFixo: true }
const semSalario: EstadoOnboarding = { recebeSalarioFixo: false }

describe('avanço com salário fixo', () => {
  it('percorre todos os passos em ordem', () => {
    expect(proximoPasso('nome', comSalario)).toBe('moeda')
    expect(proximoPasso('moeda', comSalario)).toBe('pais')
    expect(proximoPasso('pais', comSalario)).toBe('objetivo')
    expect(proximoPasso('objetivo', comSalario)).toBe('salario')
    expect(proximoPasso('salario', comSalario)).toBe('valor')
    expect(proximoPasso('valor', comSalario)).toBe('pagamento')
    expect(proximoPasso('pagamento', comSalario)).toBe('conectar')
    expect(proximoPasso('conectar', comSalario)).toBe('concluido')
  })
})

describe('avanço com renda variável', () => {
  it('pula valor e dia de pagamento', () => {
    expect(proximoPasso('salario', semSalario)).toBe('conectar')
  })
})

describe('retrocesso', () => {
  it('volta passo a passo com salário fixo', () => {
    expect(passoAnterior('conectar', comSalario)).toBe('pagamento')
    expect(passoAnterior('pagamento', comSalario)).toBe('valor')
    expect(passoAnterior('valor', comSalario)).toBe('salario')
  })

  it('volta de conectar direto para salário com renda variável', () => {
    expect(passoAnterior('conectar', semSalario)).toBe('salario')
  })

  it('mantém o primeiro passo ao tentar voltar dele', () => {
    expect(passoAnterior('nome', comSalario)).toBe('nome')
  })
})

describe('indicador de progresso', () => {
  it('numera os passos a partir de zero', () => {
    expect(indiceDoPasso('nome')).toBe(0)
    expect(indiceDoPasso('concluido')).toBe(PASSOS.length - 1)
  })

  it('tem 9 passos, como no design', () => {
    expect(PASSOS).toHaveLength(9)
  })
})

describe('ida e volta são simétricas', () => {
  it('voltar desfaz avançar, nos dois cenários de renda', () => {
    for (const estado of [comSalario, semSalario]) {
      for (const passo of PASSOS) {
        if (passo === 'concluido') continue
        // Skip invisible steps (valor and pagamento are only visible for fixed income)
        if ((passo === 'valor' || passo === 'pagamento') && !estado.recebeSalarioFixo) continue
        const avancou = proximoPasso(passo, estado)
        expect(passoAnterior(avancou, estado)).toBe(passo)
      }
    }
  })
})
