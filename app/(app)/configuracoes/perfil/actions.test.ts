import { describe, it, expect, vi, beforeEach } from 'vitest'

// vi.mock é içado para o topo, então os imports abaixo já chegam mockados —
// mesma forma de app/(app)/metas/actions.test.ts.
vi.mock('@/lib/db/profile', () => ({ getProfile: vi.fn(), updateProfile: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { getProfile, updateProfile } from '@/lib/db/profile'
import { auth } from '@/lib/auth'
import { salvarPerfil, type PerfilData } from './actions'

const PERFIL_NO_BANCO = {
  id: 'perfil-1',
  userId: 'user-1',
  nome: 'Rafael',
  pais: 'BR',
  moedaBase: 'BRL',
  objetivo: 'ORGANIZAR',
  recebeSalarioFixo: true,
  salarioAproximado: 980_000,
  diaPagamento: 'Dia 5',
  onboardingConcluido: true,
  criadoEm: new Date('2026-07-25T00:00:00Z'),
  atualizadoEm: new Date('2026-07-25T00:00:00Z'),
}

const VALIDO: PerfilData = {
  nome: 'Rafael Silva',
  pais: 'BR',
  objetivo: 'INVESTIR',
  recebeSalarioFixo: true,
  salarioAproximado: '12.000,00',
  diaPagamento: 'Dia 10',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(getProfile).mockResolvedValue(PERFIL_NO_BANCO as never)
  vi.mocked(updateProfile).mockResolvedValue(PERFIL_NO_BANCO as never)
})

describe('salvarPerfil', () => {
  it('salva os campos editáveis convertendo o salário para centavos', async () => {
    const result = await salvarPerfil(VALIDO)

    expect(result).toEqual({ ok: true })
    expect(updateProfile).toHaveBeenCalledWith('user-1', {
      nome: 'Rafael Silva',
      pais: 'BR',
      objetivo: 'INVESTIR',
      recebeSalarioFixo: true,
      salarioAproximado: 1_200_000,
      diaPagamento: 'Dia 10',
    })
  })

  it('nunca escreve moeda base nem e-mail', async () => {
    await salvarPerfil(VALIDO)

    const [, escrito] = vi.mocked(updateProfile).mock.calls[0]
    expect(escrito).not.toHaveProperty('moedaBase')
    expect(escrito).not.toHaveProperty('email')
  })

  it('interpreta o valor com a moeda do banco, não com a do formulário', async () => {
    vi.mocked(getProfile).mockResolvedValue({
      ...PERFIL_NO_BANCO,
      moedaBase: 'USD',
    } as never)

    // "1,200.00" só vale 1200 se lido como dólar; lido como real daria 120.
    await salvarPerfil({ ...VALIDO, salarioAproximado: '1,200.00' })

    expect(updateProfile).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ salarioAproximado: 120_000 }),
    )
  })

  it('limpa salário e dia de pagamento quando o salário fixo é desmarcado', async () => {
    await salvarPerfil({
      ...VALIDO,
      recebeSalarioFixo: false,
      salarioAproximado: '12.000,00',
      diaPagamento: 'Dia 10',
    })

    expect(updateProfile).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        recebeSalarioFixo: false,
        salarioAproximado: null,
        diaPagamento: null,
      }),
    )
  })

  it('aceita salário fixo sem valor informado', async () => {
    await salvarPerfil({ ...VALIDO, salarioAproximado: '', diaPagamento: '' })

    expect(updateProfile).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ salarioAproximado: null, diaPagamento: null }),
    )
  })

  it('recusa nome vazio', async () => {
    const result = await salvarPerfil({ ...VALIDO, nome: '   ' })

    expect(result).toEqual({ ok: false, error: 'Informe seu nome.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa país fora da lista', async () => {
    const result = await salvarPerfil({ ...VALIDO, pais: 'ZZ' })

    expect(result).toEqual({ ok: false, error: 'Selecione um país da lista.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa dia de pagamento fora da lista', async () => {
    const result = await salvarPerfil({ ...VALIDO, diaPagamento: 'Dia 31' })

    expect(result).toEqual({
      ok: false,
      error: 'Selecione um dia de pagamento da lista.',
    })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa salário zerado ou negativo', async () => {
    const result = await salvarPerfil({ ...VALIDO, salarioAproximado: '0,00' })

    expect(result).toEqual({ ok: false, error: 'Informe um salário válido.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa salário acima do limite da coluna', async () => {
    const result = await salvarPerfil({ ...VALIDO, salarioAproximado: '99.999.999,00' })

    expect(result).toEqual({ ok: false, error: 'Informe um salário válido.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa sem sessão', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)

    const result = await salvarPerfil(VALIDO)

    expect(result).toEqual({ ok: false, error: 'Sessão expirada.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('recusa quando não há perfil', async () => {
    vi.mocked(getProfile).mockResolvedValue(null as never)

    const result = await salvarPerfil(VALIDO)

    expect(result).toEqual({ ok: false, error: 'Perfil não encontrado.' })
    expect(updateProfile).not.toHaveBeenCalled()
  })
})
