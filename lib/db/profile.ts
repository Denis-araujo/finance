import type { Objetivo, Prisma } from '@prisma/client'
import { prisma } from './client'

export function getProfile(userId: string) {
  return prisma.userProfile.findUnique({ where: { userId } })
}

type CamposPerfil = Omit<Prisma.UserProfileUncheckedCreateInput, 'userId'>

export function upsertProfile(userId: string, data: CamposPerfil) {
  return prisma.userProfile.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  })
}

/**
 * Campos que a tela de Configurações deixa editar.
 *
 * `moedaBase` fica de fora de propósito: `Transaction` não tem moeda
 * própria e toda a interface formata com `UserProfile.moedaBase`, então
 * trocá-la transformaria R$ 1.000,00 em US$ 1.000,00 na base inteira, sem
 * converter nada. Deixar o campo fora deste tipo é o que impede a Server
 * Action de aceitá-lo — `readOnly` no formulário não protegeria de uma
 * chamada direta à ação.
 */
export type CamposEditaveisPerfil = {
  nome: string
  pais: string
  objetivo: Objetivo
  recebeSalarioFixo: boolean
  salarioAproximado: number | null
  diaPagamento: string | null
}

export function updateProfile(userId: string, data: CamposEditaveisPerfil) {
  return prisma.userProfile.update({ where: { userId }, data })
}
