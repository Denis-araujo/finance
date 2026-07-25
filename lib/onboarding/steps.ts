export const PASSOS = [
  'nome',
  'moeda',
  'pais',
  'objetivo',
  'salario',
  'valor',
  'pagamento',
  'conectar',
  'concluido',
] as const

export type PassoOnboarding = (typeof PASSOS)[number]

export interface EstadoOnboarding {
  recebeSalarioFixo: boolean
}

/** Passos exibidos apenas para quem tem renda fixa mensal. */
const PASSOS_DE_SALARIO: ReadonlySet<PassoOnboarding> = new Set<PassoOnboarding>(
  ['valor', 'pagamento'],
)

function visivel(passo: PassoOnboarding, estado: EstadoOnboarding): boolean {
  return estado.recebeSalarioFixo || !PASSOS_DE_SALARIO.has(passo)
}

export function indiceDoPasso(passo: PassoOnboarding): number {
  return PASSOS.indexOf(passo)
}

export function proximoPasso(
  passo: PassoOnboarding,
  estado: EstadoOnboarding,
): PassoOnboarding {
  for (let i = indiceDoPasso(passo) + 1; i < PASSOS.length; i++) {
    if (visivel(PASSOS[i], estado)) return PASSOS[i]
  }
  return 'concluido'
}

export function passoAnterior(
  passo: PassoOnboarding,
  estado: EstadoOnboarding,
): PassoOnboarding {
  for (let i = indiceDoPasso(passo) - 1; i >= 0; i--) {
    if (visivel(PASSOS[i], estado)) return PASSOS[i]
  }
  return PASSOS[0]
}
