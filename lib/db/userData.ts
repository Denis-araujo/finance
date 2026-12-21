import { prisma } from './client'

/**
 * Despejo completo do domínio de um usuário, para a exportação de dados.
 *
 * Cada modelo lista os campos com `select` explícito, e isso é regra, não
 * estilo: `passwordHash`, `Session` e os tokens de `AuthAccount` são
 * segredos de autenticação, não "meus dados". Um `include` conveniente os
 * levaria para um arquivo JSON na pasta de Downloads do usuário.
 *
 * Valores continuam em centavos e datas em ISO, como no banco — o arquivo é
 * um despejo fiel, não um relatório. O CSV de /relatorios é a outra coisa:
 * recorta o mês corrente e é feito para o Excel.
 */
export async function exportUserData(userId: string) {
  const [
    perfil,
    contas,
    cartoes,
    categorias,
    transacoes,
    parcelas,
    orcamentos,
    metas,
    regras,
    importacoes,
    merchants,
  ] = await Promise.all([
    prisma.userProfile.findUnique({
      where: { userId },
      select: {
        nome: true,
        pais: true,
        moedaBase: true,
        objetivo: true,
        recebeSalarioFixo: true,
        salarioAproximado: true,
        diaPagamento: true,
        criadoEm: true,
      },
    }),
    prisma.account.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        nome: true,
        instituicao: true,
        tipo: true,
        moeda: true,
        saldoAtual: true,
        arquivada: true,
        criadoEm: true,
      },
    }),
    prisma.creditCard.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        accountId: true,
        nome: true,
        bandeira: true,
        limite: true,
        diaFechamento: true,
        diaVencimento: true,
        arquivado: true,
        criadoEm: true,
      },
    }),
    prisma.category.findMany({
      where: { userId },
      orderBy: { nome: 'asc' },
      select: { id: true, nome: true, icone: true, cor: true, tipo: true, parentId: true },
    }),
    prisma.transaction.findMany({
      where: { userId },
      orderBy: { data: 'asc' },
      select: {
        id: true,
        data: true,
        valor: true,
        descricao: true,
        tipo: true,
        status: true,
        origem: true,
        accountId: true,
        creditCardId: true,
        categoryId: true,
        installmentId: true,
        importId: true,
        transferId: true,
        merchantId: true,
        criadoEm: true,
      },
    }),
    prisma.installment.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        creditCardId: true,
        descricao: true,
        valorTotal: true,
        numeroParcelas: true,
        primeiraData: true,
        criadoEm: true,
      },
    }),
    prisma.budget.findMany({
      where: { userId },
      orderBy: { mesReferencia: 'asc' },
      select: { id: true, categoryId: true, valorMensal: true, mesReferencia: true },
    }),
    prisma.goal.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        nome: true,
        icone: true,
        valorAlvo: true,
        valorAtual: true,
        prazo: true,
        concluida: true,
        criadoEm: true,
        contributions: {
          orderBy: { data: 'asc' },
          select: { id: true, valor: true, data: true, criadoEm: true },
        },
      },
    }),
    prisma.categoryRule.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        padraoDescricao: true,
        categoryId: true,
        ativa: true,
        criadoEm: true,
      },
    }),
    prisma.import.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: {
        id: true,
        nomeArquivo: true,
        formato: true,
        status: true,
        totalLinhas: true,
        totalImportadas: true,
        totalRevisao: true,
        erro: true,
        criadoEm: true,
      },
    }),
    prisma.merchant.findMany({
      where: { userId },
      orderBy: { criadoEm: 'asc' },
      select: { id: true, merchantKey: true, nomeExibicao: true, criadoEm: true },
    }),
  ])

  return {
    perfil,
    contas,
    cartoes,
    categorias,
    transacoes,
    parcelas,
    orcamentos,
    metas,
    regras,
    importacoes,
    merchants,
  }
}

export type DadosExportados = Awaited<ReturnType<typeof exportUserData>>
