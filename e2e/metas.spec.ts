import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function uniqueEmail() {
  return `teste-metas-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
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

test('cria a primeira meta e registra um aporte', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  await page.goto('/metas')
  await expect(page.getByText('Nenhuma meta ainda')).toBeVisible()

  await page.getByRole('button', { name: '+ Nova meta' }).click()
  const novaMeta = page.getByRole('dialog', { name: 'Nova meta' })
  await novaMeta.getByPlaceholder('Ex: Reserva de emergência').fill('Viagem para o Chile')
  await novaMeta.getByPlaceholder('0,00').fill('12000,00')
  await novaMeta.getByRole('button', { name: 'Criar meta' }).click()

  // O nome da meta aparece em 3 lugares na tela ao mesmo tempo (resumo
  // "Próxima conquista", card da própria meta e "Próximas conquistas") —
  // escopar à seção "Suas metas" afirma o fato que interessa (a meta entrou
  // na lista do usuário) sem depender de posição no DOM.
  const secaoMetas = page
    .locator('section')
    .filter({ has: page.getByText('Suas metas', { exact: true }) })
  await expect(secaoMetas.getByText('Viagem para o Chile')).toBeVisible()
  // Meta recém-criada não tem aporte nenhum: nasce sem ritmo e sem previsão.
  await expect(page.getByText('sem ritmo')).toBeVisible()
  await expect(page.getByText('Previsão: —')).toBeVisible()

  await page.getByRole('button', { name: 'Registrar aporte' }).click()
  const aporte = page.getByRole('dialog', { name: 'Registrar aporte' })
  await aporte.getByPlaceholder('0,00').fill('3000,00')
  await aporte.getByRole('button', { name: 'Registrar' }).click()

  // Mesma família da contradição 1: R$ 3.000,00 casa também com "Total
  // economizado" (GoalsSummary) porque há só uma meta — escopar à seção
  // afirma o que interessa (o acumulado do card refletiu o aporte).
  await expect(secaoMetas.getByText('R$ 3.000,00')).toBeVisible()
  await expect(page.getByText(/25% concluído/)).toBeVisible()
  // Mesma causa raiz da contradição 2 (NBSP entre "R$" e o valor não bate
  // com espaço ASCII em regex) — string em vez de regex. E mesma família da
  // contradição 1: a frase também aparece em "Próximas conquistas"
  // (UpcomingAchievements), já que a única meta entra nessa lista — escopo
  // à "Suas metas" de novo.
  await expect(secaoMetas.getByText('faltam R$ 9.000,00')).toBeVisible()
})

test('definir um limite tira o card de orçamento do estado vazio', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  await page.goto('/dashboard')
  await expect(page.getByRole('link', { name: /definir um limite/i })).toBeVisible()

  await page.goto('/metas')
  await expect(page.getByText('Nenhum limite definido')).toBeVisible()

  await page.getByRole('button', { name: '+ Definir limite' }).click()
  const limite = page.getByRole('dialog', { name: 'Definir limite' })
  await limite.getByLabel('Categoria').selectOption({ label: 'Alimentação' })
  await limite.getByPlaceholder('0,00').fill('800,00')
  await limite.getByRole('button', { name: 'Salvar' }).click()

  await expect(page.getByText('Nenhum limite definido')).toHaveCount(0)
  // `formatMoney` (Intl.NumberFormat pt-BR) usa espaço não separável (NBSP)
  // entre "R$" e o valor. O matcher de string do Playwright normaliza
  // espaço em branco (inclusive NBSP) antes de comparar; o de regex não —
  // por isso aqui é string, não regex.
  await expect(page.getByText('R$ 0,00 de R$ 800,00')).toBeVisible()

  await page.goto('/dashboard')
  await expect(page.getByRole('link', { name: /definir um limite/i })).toHaveCount(0)
  await expect(page.getByText('de R$ 800,00')).toBeVisible()
  await expect(page.getByText(/0% usado/)).toBeVisible()
})
