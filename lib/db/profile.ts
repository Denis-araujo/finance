import { prisma } from './client'

export function getProfile(userId: string) {
  return prisma.userProfile.findUnique({ where: { userId } })
}

export async function onboardingConcluido(userId: string): Promise<boolean> {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { onboardingConcluido: true },
  })
  return profile?.onboardingConcluido ?? false
}
