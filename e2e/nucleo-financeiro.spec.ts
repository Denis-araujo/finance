import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// Mesma URL do banco de teste já usada em playwright.config.ts. O processo
// do test runner é separado do dev server que o Playwright sobe — importar
// lib/db/client aqui pegaria o DATABASE_URL do .env local, não o do banco
// de teste, então a conexão é montada direto, sem passar pelo singleton do
// app.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function emailUnico() {
  return `teste-financeiro-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

async function cadastrarEOnboardar(page: Page, email: string) {
  await page.goto('/login')
  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.getByPlaceholder('seu@email.com').fill(email)
  await page.getByPlaceholder('Senha').fill('senha-de-teste-123')
  await page.getByRole('button', { name: 'Criar conta grátis' }).click()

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

// Não cria categoria: o onboarding já gera as categorias padrão (inclui
// "Alimentação") ao ser concluído em cadastrarEOnboardar. Criar outra aqui
// duplicaria o nome e quebraria os seletores de UI, que esperam um único
// botão/opção por categoria.
async function semearConta(email: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } })

  const conta = await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      instituicao: 'Nubank',
      saldoAtual: 100_000,
    },
  })

  return { userId: user.id, contaId: conta.id }
}

test('cria uma transação, ela aparece na lista e o filtro de busca funciona', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  await semearConta(email)

  await page.getByRole('link', { name: 'Transações' }).click()
  await expect(page).toHaveURL('/transacoes')

  await page.getByRole('button', { name: '+ Nova transação' }).click()
  const modal = page.getByRole('dialog', { name: 'Nova transação' })
  await modal.getByPlaceholder('Ex: Mercado, Uber, Freela').fill('Supermercado')
  await modal.getByRole('button', { name: 'Alimentação' }).click()
  await modal.getByRole('button', { name: 'Conta corrente' }).click()
  // Preenche o valor só depois de escolher a conta: selecionar conta/cartão
  // limpa o campo Valor (evita reinterpretar um número já digitado sob a
  // moeda errada quando a conta escolhida tem moeda diferente da moedaBase).
  await modal.getByPlaceholder('0,00').fill('150,00')
  await modal.getByRole('button', { name: 'Adicionar' }).click()

  await expect(page.getByText('Supermercado')).toBeVisible()
  await expect(page.getByText('Hoje')).toBeVisible()

  await page.getByPlaceholder('Buscar por descrição...').fill('nada-corresponde')
  await expect(page.getByText('Nenhuma transação encontrada com esses filtros.')).toBeVisible()

  await page.getByRole('button', { name: 'Limpar filtros' }).click()
  await expect(page.getByText('Supermercado')).toBeVisible()
})

test('recategoriza uma transação existente pelo dropdown da linha', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  const { userId, contaId } = await semearConta(email)

  const transporte = await prisma.category.create({
    data: {
      userId,
      nome: 'Transporte',
      icone: '🚗',
      cor: 'oklch(50% 0.13 70)',
      tipo: 'DESPESA',
    },
  })
  await prisma.transaction.create({
    data: {
      userId,
      descricao: 'Uber',
      valor: 2_200,
      data: new Date(),
      tipo: 'DESPESA',
      accountId: contaId,
      categoryId: transporte.id,
    },
  })

  await page.goto('/transacoes')
  await expect(page.getByText('Uber')).toBeVisible()

  await page.getByRole('button', { name: 'Editar categoria de Uber' }).click()
  await page.getByRole('button', { name: 'Categorizar Uber como Alimentação' }).click()

  // Não usa page.getByText('Alimentação') aqui: o chip de filtro de
  // categoria tem o mesmo texto, e o assert ficaria ambíguo (dois
  // elementos). Escopar pela linha da transação resolve isso.
  const linhaUber = page.getByTestId('linha-transacao').filter({ hasText: 'Uber' })
  await expect(linhaUber.getByText('Alimentação')).toBeVisible()
})
