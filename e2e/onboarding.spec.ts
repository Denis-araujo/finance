import { test, expect } from '@playwright/test'

/** E-mail único por execução — o cadastro rejeita duplicados. */
function emailUnico() {
  return `teste-${Date.now()}@exemplo.com`
}

test('cadastro e onboarding completo com salário fixo', async ({ page }) => {
  await page.goto('/login')

  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.getByPlaceholder('seu@email.com').fill(emailUnico())
  await page.getByPlaceholder('Senha').fill('senha-de-teste-123')
  await page.getByRole('button', { name: 'Criar conta grátis' }).click()

  await expect(
    page.getByText('Isto não é um app de controle de gastos.'),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Vamos te conhecer' }).click()

  await page.getByPlaceholder('Seu nome').fill('Rafael')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await page.getByRole('button', { name: 'R$ BRL' }).click()
  await page.getByRole('button', { name: '🇧🇷 Brasil' }).click()
  await page.getByRole('button', { name: 'Organizar meus gastos' }).click()

  await expect(
    page.getByText('Você recebe um salário mensal fixo?'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Sim', exact: true }).click()

  await page.getByPlaceholder('0,00').fill('5000,00')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await page.getByRole('button', { name: 'Dia 5' }).click()

  await expect(page.getByText('Quer conectar seus bancos agora?')).toBeVisible()
  await page.getByRole('button', { name: 'Prefiro fazer isso depois' }).click()

  await expect(page.getByText('Prontinho, Rafael.')).toBeVisible()
  await page.getByRole('button', { name: 'Ir para o Dashboard' }).click()

  await expect(page).toHaveURL('/dashboard')
  await expect(page.getByRole('link', { name: 'Transações' })).toBeVisible()
})

test('renda variável pula os passos de valor e dia de pagamento', async ({ page }) => {
  await page.goto('/login')

  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.getByPlaceholder('seu@email.com').fill(emailUnico())
  await page.getByPlaceholder('Senha').fill('senha-de-teste-123')
  await page.getByRole('button', { name: 'Criar conta grátis' }).click()

  await page.getByRole('link', { name: 'Vamos te conhecer' }).click()

  await page.getByPlaceholder('Seu nome').fill('Ana')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'R$ BRL' }).click()
  await page.getByRole('button', { name: '🇧🇷 Brasil' }).click()
  await page.getByRole('button', { name: 'Investir' }).click()

  await page.getByRole('button', { name: 'Não, é variável' }).click()

  // Vai direto para "conectar", sem passar por valor nem dia de pagamento.
  await expect(page.getByText('Quer conectar seus bancos agora?')).toBeVisible()
})
