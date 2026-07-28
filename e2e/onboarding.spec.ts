import { test, expect } from '@playwright/test'

/**
 * E-mail único por execução — o cadastro rejeita duplicados. O sufixo
 * aleatório importa: só `Date.now()` colide quando dois testes começam no
 * mesmo milissegundo, o que acontece com workers em paralelo (o padrão do
 * Playwright) e derruba o cadastro com violação de unicidade.
 */
function emailUnico() {
  return `teste-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

test('cadastro e onboarding completo com salário fixo', async ({ page }) => {
  await page.goto('/login')

  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.getByPlaceholder('seu@email.com').fill(emailUnico())
  await page.getByPlaceholder('Senha').fill('senha-de-teste-123')
  await page.getByRole('button', { name: 'Criar conta grátis' }).click()

  // Espera a navegação explicitamente antes de olhar o conteúdo. Sem isto,
  // um cadastro que falha produz "elemento não encontrado" na asserção
  // seguinte, sem dizer onde a página realmente parou; com isto a mensagem
  // mostra a URL de fato ("esperava /boas-vindas, recebeu /login").
  await expect(page).toHaveURL('/boas-vindas')

  // Busca pelo papel de heading, não por texto solto: o route announcer do
  // Next (`<div id="__next-route-announcer__">`) repete o título da página
  // durante a navegação, e um getByText casa com os dois — falha
  // intermitente de strict mode, dependendo do timing.
  await expect(
    page.getByRole('heading', { name: 'Isto não é um app de controle de gastos.' }),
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
