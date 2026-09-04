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

/**
 * Conta criada por OAuth não tem `passwordHash` — o provider Credentials já
 * recusa esse login. A tela de Segurança precisa saber disso para mostrar o
 * formulário de senha ou a explicação do Google, e para isso basta um
 * boolean: o hash em si não sai do banco por aqui.
 */
export async function hasPassword(userId: string): Promise<boolean> {
  const encontrado = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  })
  return encontrado?.passwordHash != null
}

/** Só a Server Action de troca de senha usa isto, para o `bcrypt.compare`. */
export async function findPasswordHash(userId: string): Promise<string | null> {
  const encontrado = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  })
  return encontrado?.passwordHash ?? null
}

export function updatePassword(userId: string, passwordHash: string) {
  return prisma.user.update({ where: { id: userId }, data: { passwordHash } })
}

/** O `onDelete: Cascade` do schema leva contas, cartões, transações, metas,
 * orçamentos, regras e importações junto. Nenhuma limpeza manual. */
export function deleteUser(userId: string) {
  return prisma.user.delete({ where: { id: userId } })
}
