import { prisma } from '../lib/db/client'

async function main() {
  const email = process.argv[2]
  if (!email) {
    throw new Error('Uso: npx prisma db seed -- <email-do-usuario-ja-cadastrado>')
  }

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) {
    throw new Error(
      `Nenhum usuário encontrado com o e-mail ${email}. Cadastre-se e complete o onboarding no app antes de rodar o seed.`,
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

  const categoriasSeed = [
    { nome: 'Salário', icone: '💰', cor: 'oklch(60% 0.13 155)', tipo: 'RECEITA' as const },
    { nome: 'Freelance', icone: '💻', cor: 'oklch(56% 0.16 275)', tipo: 'RECEITA' as const },
    { nome: 'Alimentação', icone: '🍽️', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' as const },
    { nome: 'Transporte', icone: '🚗', cor: 'oklch(50% 0.13 70)', tipo: 'DESPESA' as const },
    { nome: 'Moradia', icone: '🏠', cor: 'oklch(56% 0.16 275)', tipo: 'DESPESA' as const },
    { nome: 'Lazer', icone: '🎮', cor: 'oklch(60% 0.13 155)', tipo: 'DESPESA' as const },
    { nome: 'Saúde', icone: '🏥', cor: 'oklch(58% 0.16 25)', tipo: 'DESPESA' as const },
    { nome: 'Assinaturas', icone: '📱', cor: 'oklch(50% 0.13 70)', tipo: 'DESPESA' as const },
  ]

  const categorias = await Promise.all(
    categoriasSeed.map((c) => prisma.category.create({ data: { userId: user.id, ...c } })),
  )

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
