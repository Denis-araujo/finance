import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { todayLocal } from '../lib/utils/todayLocal'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

function uniqueEmail() {
  return `teste-norte-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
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

test('conta nova mostra o estado vazio do Echo', async ({ page }) => {
  await signUpAndOnboard(page, uniqueEmail())

  await page.goto('/norte')

  await expect(page.getByText(/ainda não tem dados suficientes/i)).toBeVisible()
  // Os blocos dos Sub-projetos 7, 8 e 9 aparecem desde já, desabilitados.
  await expect(page.getByText('Projeção de saldo')).toBeVisible()
})

test('o Echo comenta um limite estourado', async ({ page }) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  const user = await prisma.user.findUniqueOrThrow({ where: { email } })
  const conta = await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      instituicao: 'Nubank',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      saldoAtual: 500_000,
    },
  })
  const categoria = await prisma.category.create({
    data: {
      userId: user.id,
      nome: 'Transporte',
      icone: '🚗',
      cor: 'oklch(58% 0.16 25)',
      tipo: 'DESPESA',
    },
  })

  // todayLocal(), não `new Date()` com getters UTC: o app consulta limites
  // com `currentBudgetLimits(userId, startOfMonth(todayLocal()))` — nas
  // primeiras ~3 horas do dia 1 em UTC-3, um `new Date()` cru já está no
  // mês seguinte em UTC enquanto o app ainda está no mês anterior, e o
  // limite semeado no mês errado faz as duas asserções abaixo falharem.
  const hoje = todayLocal()
  const mesReferencia = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1))

  // O campo é valorMensal, não valor — ver prisma/schema.prisma:254.
  await prisma.budget.create({
    data: { userId: user.id, categoryId: categoria.id, valorMensal: 20_000, mesReferencia },
  })
  await prisma.transaction.create({
    data: {
      userId: user.id,
      accountId: conta.id,
      categoryId: categoria.id,
      descricao: 'Combustível',
      valor: 35_000,
      tipo: 'DESPESA',
      status: 'CONFIRMADA',
      data: new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 5)),
    },
  })

  await page.goto('/norte')

  await expect(page.getByText(/Transporte passou do limite/)).toBeVisible()

  // A mesma regra serve o Dashboard — é o ponto do escopo por superfície.
  await page.goto('/dashboard')
  await expect(page.getByText(/Transporte passou do limite/)).toBeVisible()
})

test('compra do mês anterior ainda na fatura aberta conta no insight de cartão', async ({
  page,
}) => {
  const email = uniqueEmail()
  await signUpAndOnboard(page, email)

  const user = await prisma.user.findUniqueOrThrow({ where: { email } })

  // Regressão da correção 31a61e7: o ciclo de fatura não começa no dia 1 do
  // mês — um cartão que ainda não fechou este mês tem `cycle.from` no mês
  // anterior (lib/finance/invoice.ts). Fechamento = dia de hoje garante que
  // a fatura deste mês ainda está aberta (hoje <= fechamento) e joga
  // `cycle.from` para o dia seguinte ao fechamento anterior, no mês
  // passado — exatamente o cenário que `cardTx` descartava antes da
  // correção.
  //
  // `todayLocal()`, e não `new Date()` com getters UTC: é o que
  // `app/(app)/norte/page.tsx` passa para `computeCardSummary`. Um `new
  // Date()` cru já vem certo na maioria dos fusos, mas diverge do "hoje" do
  // app perto da meia-noite local em fusos positivos (ex.: UTC+9 entre
  // 00h-09h locais ainda está no dia UTC anterior) — o mesmo desalinhamento
  // que `todayLocal()` existe para evitar no app.
  const hoje = todayLocal()
  const diaHoje = hoje.getUTCDate()
  const diasNoMesAnterior = new Date(
    Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 0),
  ).getUTCDate()

  // É preciso de folga de ao menos 2 dias no mês anterior para encaixar a
  // compra depois do fechamento anterior e ainda antes do dia 1 deste mês.
  // Perto do fim de meses de 29-31 dias que sucedem um mês curto (fevereiro
  // e afins), essa folga pode não existir num dia específico do calendário
  // — nesse caso o cenário não é construível de forma estável nesse dia, e
  // o teste é pulado em vez de forçado (não "passa por sorte"). A checagem
  // vem antes de qualquer `prisma.create`, para uma execução pulada não
  // deixar linha órfã no banco.
  test.skip(
    diasNoMesAnterior - diaHoje < 2,
    'Hoje está perto demais do fim do mês para o mês anterior ter folga suficiente na fatura aberta.',
  )

  const conta = await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      instituicao: 'Nubank',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      saldoAtual: 500_000,
    },
  })

  const cartao = await prisma.creditCard.create({
    data: {
      userId: user.id,
      accountId: conta.id,
      nome: 'Cartão Nubank',
      limite: 100_000,
      diaFechamento: diaHoje,
      diaVencimento: 10,
    },
  })

  // Dois dias depois do fechamento anterior: dentro do ciclo aberto, mas
  // ainda no mês passado.
  const dataCompra = new Date(
    Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - 1, diaHoje + 2),
  )
  await prisma.transaction.create({
    data: {
      userId: user.id,
      creditCardId: cartao.id,
      descricao: 'Passagem aérea',
      valor: 60_000,
      tipo: 'DESPESA',
      status: 'CONFIRMADA',
      data: dataCompra,
    },
  })

  await page.goto('/norte')

  // 60% de R$ 1.000,00 de limite — a compra do mês anterior precisa contar
  // para o uso da fatura aberta para este insight aparecer.
  await expect(page.getByText('Cartão Nubank já usou 60% do limite')).toBeVisible()
})
