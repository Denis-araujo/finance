import { prisma } from '../lib/db/client'
import { createDefaultCategories } from '../lib/db/categories'

async function main() {
  const email = process.argv[2]
  if (!email) {
    throw new Error('Uso: npx prisma db seed -- <email-do-usuario-ja-cadastrado>')
  }

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) {
    throw new Error(
      `Nenhum usuário encontrado com o e-mail ${email}. Crie a conta com "npm run db:create-user -- ${email} <senha>" e complete o onboarding no app antes de rodar o seed.`,
    )
  }

  const contaCorrente = await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Conta corrente',
      tipo: 'CORRENTE',
      moeda: 'BRL',
      instituicao: 'Nubank',
      saldoAtual: 350_000,
    },
  })
  await prisma.account.create({
    data: {
      userId: user.id,
      nome: 'Poupança',
      tipo: 'POUPANCA',
      moeda: 'BRL',
      instituicao: 'Nubank',
      saldoAtual: 1_200_000,
    },
  })
  const cartao = await prisma.creditCard.create({
    data: {
      userId: user.id,
      accountId: contaCorrente.id,
      nome: 'Cartão Nubank',
      limite: 500_000,
      diaFechamento: 20,
      diaVencimento: 27,
    },
  })

  // createDefaultCategories é idempotente: se o usuário já concluiu o
  // onboarding (o caminho normal antes de rodar este script), as categorias
  // padrão já existem e isso vira um no-op — sem duplicar.
  await createDefaultCategories(user.id)
  const categorias = await prisma.category.findMany({ where: { userId: user.id } })

  const salario = categorias.find((c) => c.nome === 'Salário')!
  const alimentacao = categorias.find((c) => c.nome === 'Alimentação')!
  const transporte = categorias.find((c) => c.nome === 'Transporte')!

  const hoje = new Date()
  const ontem = new Date(hoje.getTime() - 86_400_000)

  await prisma.transaction.createMany({
    data: [
      {
        userId: user.id,
        descricao: 'Salário',
        valor: 500_000,
        data: hoje,
        tipo: 'RECEITA',
        categoryId: salario.id,
        accountId: contaCorrente.id,
      },
      {
        userId: user.id,
        descricao: 'Supermercado',
        valor: 34_500,
        data: hoje,
        tipo: 'DESPESA',
        categoryId: alimentacao.id,
        creditCardId: cartao.id,
      },
      {
        userId: user.id,
        descricao: 'Uber',
        valor: 2_200,
        data: ontem,
        tipo: 'DESPESA',
        categoryId: transporte.id,
        accountId: contaCorrente.id,
      },
    ],
  })

  console.log(
    `Seed concluído para ${email}: 2 contas, 1 cartão, ${categorias.length} categorias, 3 transações.`,
  )
}

main()
  .catch((erro) => {
    console.error(erro)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
