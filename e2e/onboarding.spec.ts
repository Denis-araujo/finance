import { test, expect, type Page } from '@playwright/test'
import { criarUsuario, entrar, emailUnico } from './helpers/conta'

/**
 * O cadastro saiu da tela de login em 2026-09-04, então a conta nasce no
 * banco e o teste entra por e-mail e senha. O onboarding continua sendo o
 * assunto: `requireProfile` manda quem ainda não o concluiu para
 * `/boas-vindas`, e é ali que os dois testes começam.
 */
async function entrarComContaSemPerfil(page: Page) {
  const email = emailUnico('onboarding')
  await criarUsuario(email)
  await entrar(page, email)
}

test('onboarding completo com salário fixo', async ({ page }) => {
  await entrarComContaSemPerfil(page)

  // Espera a navegação explicitamente antes de olhar o conteúdo. Sem isto,
  // um login que falha produz "elemento não encontrado" na asserção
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
  await entrarComContaSemPerfil(page)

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
