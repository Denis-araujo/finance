import { prisma } from './client'

export function findUserByEmail(email: string) {
  return prisma.user.findUnique({ where: { email } })
}

export function createUser(data: { email: string; passwordHash: string }) {
  return prisma.user.create({ data })
}
