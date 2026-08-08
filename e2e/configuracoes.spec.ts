import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function uniqueEmail() {
  return `teste-config-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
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

test('/configuracoes abre no Perfil', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())

  await page.goto('/configuracoes')

  await expect(page).toHaveURL('/configuracoes/perfil')
  await expect(page.getByRole('link', { name: 'Perfil' })).toHaveAttribute(
    'aria-current',
    'page',
  )
})

test('editar o nome reflete no cabeçalho', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())
  await page.goto('/configuracoes/perfil')

  await page.getByLabel('Nome completo').fill('Rafael Silva')
  await page.getByRole('button', { name: 'Salvar alterações' }).click()

  await expect(page.getByText('Alterações salvas.')).toBeVisible()

  await page.goto('/dashboard')
  // O nome aparece na saudação do Dashboard e no rodapé da Sidebar.
  await expect(page.getByText('Rafael Silva').first()).toBeVisible()
})

test('escolher o tema escuro marca o elemento raiz', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())
  await page.goto('/configuracoes/aparencia')

  await page.getByRole('button', { name: 'Escuro', exact: true }).click()

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('as seções sem dono aparecem desabilitadas', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())
  await page.goto('/configuracoes/notificacoes')

  const bloco = page.getByRole('group', { name: 'Notificações push' })
  await expect(bloco).toBeVisible()
  await expect(bloco).toHaveAttribute('aria-disabled', 'true')
})

test('a exportação devolve um arquivo JSON com os dados', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  // `page.request` compartilha os cookies da sessão do navegador.
  const resposta = await page.request.get('/api/configuracoes/export')

  expect(resposta.status()).toBe(200)
  expect(resposta.headers()['content-disposition']).toContain('attachment')
  expect(resposta.headers()['content-disposition']).toContain('echo-dados-')

  const dados = await resposta.json()
  expect(dados.perfil.nome).toBe('Rafael')
  expect(dados.transacoes).toEqual([])
  // O arquivo não pode carregar segredo de autenticação nenhum.
  expect(JSON.stringify(dados)).not.toContain('passwordHash')
})

test('excluir a conta apaga o usuário e cai no login', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)
  await page.goto('/configuracoes/privacidade')

  await page.getByRole('button', { name: 'Excluir conta' }).click()
  await page.getByLabel('Digite seu e-mail para confirmar').fill(email)
  await page.getByRole('button', { name: 'Excluir minha conta' }).click()

  await expect(page).toHaveURL('/login')
  expect(await prisma.user.findUnique({ where: { email } })).toBeNull()
})
