import { test, expect } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { emailUnico, entrarComContaNova } from './helpers/conta'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

test.afterAll(async () => {
  await prisma.$disconnect()
})

/**
 * A sessão é um JWT assinado, então ela sobrevive ao usuário: apagar a conta
 * não invalida o cookie que já está no browser. Sem os guards de layout, esse
 * cookie órfão levava ao onboarding, que travava na foreign key do perfil.
 */
test('sessão de usuário apagado volta para o login em vez do onboarding', async ({
  page,
}) => {
  const email = emailUnico('teste-sessao')
  await entrarComContaNova(page, email)

  // O cookie continua no browser depois disto.
  await prisma.user.delete({ where: { email } })

  await page.goto('/dashboard')
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
})

test('sessão de usuário apagado não entra no onboarding', async ({ page }) => {
  const email = emailUnico('teste-sessao')
  await entrarComContaNova(page, email)

  await prisma.user.delete({ where: { email } })

  await page.goto('/onboarding')
  await expect(page).toHaveURL('/login')
})
