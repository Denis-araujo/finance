import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function uniqueEmail() {
  return `teste-sessao-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

async function signUpAndOnboard(page: Page, email: string) {
  await page.goto('/login')
  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.getByPlaceholder('seu@email.com').fill(email)
  await page.getByPlaceholder('Senha').fill('senha-de-teste-123')
  await page.getByRole('button', { name: 'Criar conta grátis' }).click()

  await expect(page).toHaveURL('/boas-vindas')
  await page.getByRole('link', { name: 'Vamos te conhecer' }).click()
  await page.getByPlaceholder('Seu nome').fill('Rafael')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'R$ BRL' }).click()
  await page.getByRole('button', { name: '🇧🇷 Brasil' }).click()
  await page.getByRole('button', { name: 'Organizar meus gastos' }).click()
  await page.getByRole('button', { name: 'Não, é variável' }).click()
  await page.getByRole('button', { name: 'Prefiro fazer isso depois' }).click()
  await page.getByRole('button', { name: 'Ir para o Dashboard' }).click()
  await expect(page).toHaveURL('/dashboard')
}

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
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  // O cookie continua no browser depois disto.
  await prisma.user.delete({ where: { email } })

  await page.goto('/dashboard')
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
})

test('sessão de usuário apagado não entra no onboarding', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  await prisma.user.delete({ where: { email } })

  await page.goto('/onboarding')
  await expect(page).toHaveURL('/login')
})
