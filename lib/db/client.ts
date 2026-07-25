import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

/**
 * O hot reload do Next em desenvolvimento reexecuta este módulo a cada
 * mudança. Sem o cache global, cada reload abriria uma nova pool de
 * conexões até o Postgres recusar novas.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * Prisma 7 não abre mais conexões diretamente: o Client exige um driver
 * adapter explícito (ver decisão no relatório da Task 3). Para Postgres,
 * isso é o pacote `@prisma/adapter-pg` sobre o driver `pg`.
 */
const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
})

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}
