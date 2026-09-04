import { test, expect } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { todayLocal } from '../lib/utils/todayLocal'
import { emailUnico, entrarComContaNova } from './helpers/conta'

// Mesma URL do banco de teste de playwright.config.ts. O processo do runner
// é separado do dev server, então a conexão é montada direto.
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

/**
 * Semeia conta e transações no mês corrente. As datas são construídas a
 * partir de "hoje" para o teste não quebrar na virada do mês.
 */
async function seedData(email: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } })

  const account = await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      instituicao: 'Nubank',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      saldoAtual: 250_000,
    },
  })

  const category = await prisma.category.findFirstOrThrow({
    where: { userId: user.id, nome: 'Alimentação' },
  })

  // `todayLocal()`, e não `new Date()` com getters UTC: o app decide o mês
  // corrente pelo calendário local (lib/utils/todayLocal.ts). No último dia
  // do mês, depois das ~21h em Brasília, o UTC já virou o mês seguinte — o
  // seed cairia em agosto enquanto o Dashboard renderiza julho, e as
  // asserções falhariam sem nada ter mudado no código.
  const today = todayLocal()
  const dayOfMonth = (day: number) =>
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), day))

  await prisma.transaction.createMany({
    data: [
      {
        userId: user.id,
        data: dayOfMonth(2),
        valor: 400_000,
        descricao: 'Salário',
        tipo: 'RECEITA',
        accountId: account.id,
      },
      {
        userId: user.id,
        data: dayOfMonth(3),
        valor: 25_000,
        descricao: 'Supermercado grande',
        tipo: 'DESPESA',
        accountId: account.id,
        categoryId: category.id,
      },
      {
        userId: user.id,
        data: dayOfMonth(5),
        valor: 8_000,
        descricao: 'Padaria',
        tipo: 'DESPESA',
        accountId: account.id,
        categoryId: category.id,
      },
      // Não confirmada: não pode aparecer em nenhum número da tela.
      {
        userId: user.id,
        data: dayOfMonth(6),
        valor: 900_000,
        descricao: 'Importada sem revisar',
        tipo: 'DESPESA',
        status: 'PENDENTE_REVISAO',
        accountId: account.id,
      },
    ],
  })
}

test('dashboard mostra patrimônio, categorias e últimas transações', async ({ page }) => {
  const email = emailUnico('teste-relatorios')
  await entrarComContaNova(page, email)
  await seedData(email)

  await page.goto('/dashboard')

  await expect(page.getByText('Patrimônio total')).toBeVisible()
  await expect(page.getByText('R$ 2.500,00').first()).toBeVisible()

  await expect(page.getByText('Distribuição por categoria')).toBeVisible()
  // .first(): "Alimentação" também aparece no detalhe de cada linha de
  // "Últimas transações" (ex: "Alimentação · Conta corrente"), então o
  // texto isolado casa com mais de um elemento.
  await expect(page.getByText('Alimentação').first()).toBeVisible()

  await expect(page.getByText('Supermercado grande')).toBeVisible()

  // Linha PENDENTE_REVISAO não entra em nenhuma agregação nem na listagem.
  await expect(page.getByText('Importada sem revisar')).toHaveCount(0)
})

// Desde o Sub-projeto 5, o card de orçamento do Dashboard não é mais um
// placeholder "em breve" — ele lê os limites reais (ver actions.ts:141).
// Sem nenhum limite cadastrado, o BudgetCard mostra o convite para criar um
// (ver app/(app)/dashboard/BudgetCard.tsx), não mais um estado desabilitado.
test('dashboard convida a definir um limite quando não há orçamento cadastrado', async ({
  page,
}) => {
  const email = emailUnico('teste-relatorios')
  await entrarComContaNova(page, email)

  await page.goto('/dashboard')

  await expect(page.getByText('Orçamento do mês')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Definir um limite' })).toBeVisible()
})

test('relatórios troca o alcance do gráfico pelos chips', async ({ page }) => {
  const email = emailUnico('teste-relatorios')
  await entrarComContaNova(page, email)
  await seedData(email)

  await page.goto('/relatorios')

  await expect(page.getByText('Resumo do período')).toBeVisible()
  await expect(page.getByRole('button', { name: '6 meses' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await page.getByRole('button', { name: '12 meses' }).click()

  await expect(page.getByRole('button', { name: '12 meses' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('button', { name: '6 meses' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

test('relatórios liga a comparação com o mês anterior', async ({ page }) => {
  const email = emailUnico('teste-relatorios')
  await entrarComContaNova(page, email)
  await seedData(email)

  await page.goto('/relatorios')

  const toggle = page.getByRole('button', { name: 'Comparar com mês anterior' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')

  await toggle.click()

  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
})

test('exportar CSV baixa um arquivo com as transações do mês', async ({ page }) => {
  const email = emailUnico('teste-relatorios')
  await entrarComContaNova(page, email)
  await seedData(email)

  await page.goto('/relatorios')

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Exportar CSV' }).click(),
  ])

  expect(download.suggestedFilename()).toMatch(/^transacoes-\d{4}-\d{2}\.csv$/)

  const stream = await download.createReadStream()
  const content = (await stream.toArray()).map((chunk) => chunk.toString()).join('')

  expect(content).toContain('Data,Valor,Descrição,Categoria,Conta')
  expect(content).toContain('Supermercado grande')
  expect(content).not.toContain('Importada sem revisar')
})
