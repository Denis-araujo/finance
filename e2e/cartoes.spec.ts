import { test, expect } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { emailUnico, entrarComContaNova } from './helpers/conta'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

async function seedAccount(email: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } })
  await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      instituicao: 'Nubank',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      saldoAtual: 100_000,
    },
  })
}

test.afterAll(async () => {
  await prisma.$disconnect()
})

test('convida a adicionar o primeiro cartão e cria um pelo modal', async ({ page }) => {
  const email = emailUnico('teste-cartoes')
  await entrarComContaNova(page, email)
  await seedAccount(email)

  await page.goto('/cartoes')
  await expect(page.getByText('Nenhum cartão ainda')).toBeVisible()

  await page.getByRole('button', { name: '+ Adicionar cartão' }).click()
  const modal = page.getByRole('dialog', { name: 'Adicionar cartão' })
  await modal.getByPlaceholder('Ex: Cartão Nubank').fill('Cartão Nubank')
  await modal.getByPlaceholder('0,00').fill('5000,00')
  await modal.getByRole('button', { name: 'Adicionar' }).click()

  // "Cartão Nubank" também aparece dentro de "Cartão Nubank · vence DD/MM"
  // no mesmo card — sem exact:true o locator casa os dois nós e o teste
  // falha em modo estrito.
  await expect(page.getByText('Cartão Nubank', { exact: true })).toBeVisible()
  await expect(page.getByText('Nenhum cartão ainda')).toHaveCount(0)
  // Sem transações, a fatura nasce zerada.
  await expect(page.getByText('R$ 0,00').first()).toBeVisible()
})

test('importar fatura com parcelas mostra a compra em Parcelas futuras', async ({ page }) => {
  const email = emailUnico('teste-cartoes')
  await entrarComContaNova(page, email)
  await seedAccount(email)

  await page.goto('/cartoes')
  await page.getByRole('button', { name: '+ Adicionar cartão' }).click()
  const modal = page.getByRole('dialog', { name: 'Adicionar cartão' })
  await modal.getByPlaceholder('Ex: Cartão Nubank').fill('Cartão Nubank')
  await modal.getByPlaceholder('0,00').fill('5000,00')
  await modal.getByRole('button', { name: 'Adicionar' }).click()
  // "Cartão Nubank" também aparece dentro de "Cartão Nubank · vence DD/MM"
  // no mesmo card — sem exact:true o locator casa os dois nós e o teste
  // falha em modo estrito.
  await expect(page.getByText('Cartão Nubank', { exact: true })).toBeVisible()

  // A data usa o mês corrente para a linha cair na fatura aberta.
  const today = new Date()
  const day = (n: number) =>
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), n)).toISOString().slice(0, 10)

  const csv = [
    'date,title,amount',
    `${day(3)},Shopee Webcontinental - Parcela 2/5,"100,00"`,
    `${day(4)},Mercadinho Sao Luiz,"35,00"`,
  ].join('\n')

  await page.goto('/importacoes')
  // O destino padrão da tela é "Extrato de conta" — sem trocar para "Fatura
  // de cartão" primeiro, a lista de destinos mostra contas, não cartões, e o
  // botão "Cartão Nubank" (UploadForm.tsx) nunca aparece.
  await page.getByRole('button', { name: 'Fatura de cartão' }).click()
  await page.getByRole('button', { name: 'Cartão Nubank' }).click()
  await page.getByLabel('Arquivo CSV').setInputFiles({
    name: 'fatura.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  await page.getByRole('button', { name: 'Importar' }).click()

  await expect(page).toHaveURL(/\/importacoes\/[^/]+$/)
  // A descrição gravada perde o sufixo do parcelamento.
  await expect(page.getByText('Shopee Webcontinental')).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  // Sem esperar o redirect, o goto seguinte cancela o server action de
  // confirmarImportacao no meio do caminho (mesma race do fetch da
  // RevisaoImportacao) — a fatura nunca é gravada e a tela de cartões
  // continua mostrando "Nenhuma compra parcelada".
  await expect(page).toHaveURL('/transacoes')

  await page.goto('/cartoes')
  await expect(page.getByText('Shopee Webcontinental')).toBeVisible()
  // A parcela importada é a 2/5: a próxima a vencer é a 3/5, não a 2/5 —
  // `nextNumber` deriva do número real da parcela (via `primeiraData`), não
  // de uma contagem de transações, senão a primeira parcela confirmada de
  // uma compra em andamento (ex.: usuário começou a importar faturas
  // depois da parcela 1) mostraria o número errado.
  await expect(page.getByText(/parcela 3\/5/)).toBeVisible()
})
