import type { Prisma } from '@prisma/client'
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

export async function onboardingConcluido(userId: string): Promise<boolean> {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { onboardingConcluido: true },
  })
  return profile?.onboardingConcluido ?? false
}
