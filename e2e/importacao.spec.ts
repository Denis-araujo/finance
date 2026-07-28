import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// Mesma URL do banco de teste de e2e/nucleo-financeiro.spec.ts — o processo
// do test runner é separado do dev server, então a conexão é montada direto
// em vez de passar pelo singleton do app.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function emailUnico() {
  return `teste-importacao-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

const CSV_EXTRATO = [
  'Data,Valor,Identificador,Descrição',
  '2026-07-20,"-34,50",id-1,Supermercado Extra',
  '2026-07-21,"-22,00",id-2,UBER TRIP 001',
  '2026-07-22,"5000,00",id-3,Salário',
].join('\n')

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

async function semearConta(email: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } })
  await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      instituicao: 'Nubank',
      saldoAtual: 100_000,
    },
  })
}

test.afterAll(async () => {
  await prisma.$disconnect()
})

test('importa um extrato, revisa e confirma', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  await semearConta(email)

  // Cria uma regra para "uber", que deve pré-categorizar a linha do Uber.
  // A onboarding já cria as categorias padrão do usuário (Alimentação,
  // Transporte, etc. — lib/db/categories.ts), então "Transporte" já existe
  // no seletor sem precisar semear categoria manualmente.
  await page.goto('/transacoes')
  await page.getByRole('button', { name: 'Categorias e regras' }).click()
  const modal = page.getByRole('dialog', { name: 'Categorias e regras' })
  await modal.getByRole('button', { name: 'Regras automáticas' }).click()
  await modal.getByRole('button', { name: '+ Nova regra' }).click()
  await modal.getByPlaceholder('Texto na descrição (ex: uber)').fill('uber')
  await modal.getByLabel('Categoria da regra').selectOption({ label: 'Transporte' })
  await modal.getByRole('button', { name: 'Salvar' }).click()
  await expect(modal.getByText('uber')).toBeVisible()
  await modal.getByRole('button', { name: 'Fechar' }).click()

  // Sobe o extrato.
  await page.goto('/importacoes')
  await page.getByRole('button', { name: 'Conta corrente' }).click()
  await page.getByLabel('Arquivo CSV').setInputFiles({
    name: 'extrato.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(CSV_EXTRATO),
  })
  await page.getByRole('button', { name: 'Importar' }).click()

  // Cai na revisão com as três linhas, e a do Uber já categorizada.
  await expect(page).toHaveURL(/\/importacoes\/[^/]+$/)
  await expect(page.getByText('Supermercado Extra')).toBeVisible()
  await expect(page.getByText('UBER TRIP 001')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Editar categoria de UBER TRIP 001' }),
  ).toHaveText('Transporte')

  // Exclui uma linha e confirma o resto.
  await page.getByRole('button', { name: 'Excluir Salário' }).click()
  await expect(page.getByText('Salário')).toHaveCount(0)

  await page.getByRole('button', { name: 'Confirmar importação' }).click()

  // As linhas confirmadas aparecem em Transações.
  await expect(page).toHaveURL('/transacoes')
  await expect(page.getByText('Supermercado Extra')).toBeVisible()
  await expect(page.getByText('UBER TRIP 001')).toBeVisible()
  // Não usa page.getByText('Salário') aqui: "Salário" também é o nome de
  // uma das categorias padrão (lib/db/categories.ts), renderizada como chip
  // de filtro na própria tela (TransacoesView.tsx) — o texto ficaria
  // ambíguo mesmo sem nenhuma transação chamada Salário. Escopar pela linha
  // de transação (mesmo padrão de e2e/nucleo-financeiro.spec.ts) resolve.
  await expect(page.getByTestId('linha-transacao').filter({ hasText: 'Salário' })).toHaveCount(0)
})

test('reimportar o mesmo arquivo pula as duplicatas', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  await semearConta(email)

  async function importar() {
    await page.goto('/importacoes')
    await page.getByRole('button', { name: 'Conta corrente' }).click()
    await page.getByLabel('Arquivo CSV').setInputFiles({
      name: 'extrato.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(CSV_EXTRATO),
    })
    await page.getByRole('button', { name: 'Importar' }).click()
    await expect(page).toHaveURL(/\/importacoes\/[^/]+$/)
  }

  await importar()
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await expect(page).toHaveURL('/transacoes')

  // Segundo upload do mesmo arquivo: nada de novo para revisar.
  await importar()
  await expect(page.getByText('Nenhuma linha para revisar.')).toBeVisible()
})

test('rejeita arquivo que não é um extrato do Nubank', async ({ page }) => {
  const email = emailUnico()
  await cadastrarEOnboardar(page, email)
  await semearConta(email)

  await page.goto('/importacoes')
  await page.getByRole('button', { name: 'Conta corrente' }).click()
  await page.getByLabel('Arquivo CSV').setInputFiles({
    name: 'errado.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('coluna1,coluna2\nvalor1,valor2'),
  })
  await page.getByRole('button', { name: 'Importar' }).click()

  await expect(page.getByText(/não parece um extrato do Nubank/)).toBeVisible()
  await expect(page).toHaveURL('/importacoes')
})
