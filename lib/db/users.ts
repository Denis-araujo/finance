import { prisma } from './client'

/**
 * A sessão é um JWT assinado (`lib/auth/config.ts`), então ela sobrevive ao
 * usuário: um cookie de alguém apagado do banco continua criptograficamente
 * válido, e o middleware — que roda no edge, sem Prisma — não tem como
 * perceber. Quem estiver no servidor precisa poder perguntar.
 */
export async function userExists(userId: string): Promise<boolean> {
  const encontrado = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  })
  return encontrado !== null
}
