import type { Import, Prisma } from '@prisma/client'
import type { LinhaImportada } from '@/lib/import/tipos'
import { prisma } from './client'

const INCLUDE = {
  transactions: {
    include: { category: true },
    orderBy: { data: 'desc' },
  },
} satisfies Prisma.ImportInclude

export type ImportComLinhas = Prisma.ImportGetPayload<{ include: typeof INCLUDE }>

/**
 * Modela o XOR conta/cartão no nível de tipo: só é possível construir um
 * destino com um dos dois, o que evita depender só da CHECK do banco.
 */
export type DestinoImportacao =
  | { accountId: string; creditCardId?: undefined }
  | { accountId?: undefined; creditCardId: string }

export type LinhaParaGravar = LinhaImportada & {
  categoryId: string | null
  /** Preenchido só quando a linha é parcela de uma compra parcelada. */
  installmentId?: string | null
}

interface CriarImportInput {
  userId: string
  nomeArquivo: string
  formato: string
  destino: DestinoImportacao
  totalLinhas: number
  linhas: LinhaParaGravar[]
}

/**
 * Cria o `Import` e suas `Transaction` numa transação de banco única — a
 * regra de atomicidade da Fundação (seção 7): ou o lote inteiro entra, ou
 * nada entra, para nunca sobrar linha órfã apontando pra um import que
 * falhou no meio.
 *
 * As linhas nascem PENDENTE_REVISAO e **não** ajustam `saldoAtual`. O saldo
 * só se move em `confirmImport`, depois de o usuário revisar.
 */
export async function createImportComLinhas(input: CriarImportInput): Promise<string> {
  const semCategoria = input.linhas.filter((l) => l.categoryId === null).length

  const registro = await prisma.$transaction(async (tx) => {
    const criado = await tx.import.create({
      data: {
        userId: input.userId,
        nomeArquivo: input.nomeArquivo,
        formato: input.formato,
        // Um arquivo cujas linhas eram todas duplicatas não tem o que
        // revisar. Nascer AGUARDANDO_REVISAO deixaria o registro preso nesse
        // status para sempre, já que a tela esconde o botão de confirmar
        // quando não há linhas.
        status: input.linhas.length === 0 ? 'CONCLUIDA' : 'AGUARDANDO_REVISAO',
        totalLinhas: input.totalLinhas,
        totalImportadas: input.linhas.length,
        totalRevisao: semCategoria,
      },
    })

    if (input.linhas.length > 0) {
      await tx.transaction.createMany({
        data: input.linhas.map((linha) => ({
          userId: input.userId,
          data: linha.data,
          valor: linha.valor,
          descricao: linha.descricao,
          tipo: linha.tipo,
          status: 'PENDENTE_REVISAO' as const,
          origem: 'IMPORTADA' as const,
          categoryId: linha.categoryId,
          installmentId: linha.installmentId ?? null,
          accountId: input.destino.accountId ?? null,
          creditCardId: input.destino.creditCardId ?? null,
          importId: criado.id,
        })),
      })
    }

    return criado
  })

  return registro.id
}

export function getImportComLinhas(id: string, userId: string): Promise<ImportComLinhas | null> {
  return prisma.import.findFirst({
    where: { id, userId },
    include: INCLUDE,
  })
}

export function listImports(userId: string): Promise<Import[]> {
  return prisma.import.findMany({
    where: { userId },
    orderBy: { criadoEm: 'desc' },
  })
}

/**
 * Carrega só o necessário para a comparação de duplicata, limitado ao
 * período do arquivo — carregar a conta inteira seria desperdício num
 * histórico longo.
 */
export function buscarExistentesNoPeriodo(
  userId: string,
  destino: DestinoImportacao,
  de: Date,
  ate: Date,
): Promise<{ data: Date; valor: number; descricao: string }[]> {
  return prisma.transaction.findMany({
    where: {
      userId,
      accountId: destino.accountId ?? undefined,
      creditCardId: destino.creditCardId ?? undefined,
      data: { gte: de, lte: ate },
    },
    select: { data: true, valor: true, descricao: true },
  })
}

/**
 * A linha ainda está PENDENTE_REVISAO, então nunca entrou no `saldoAtual` e
 * não há nada a estornar. O filtro por status impede que esta função vire
 * uma porta lateral para apagar transação já confirmada.
 *
 * Os contadores do `Import` (`totalImportadas`/`totalRevisao`) foram
 * calculados uma vez em `createImportComLinhas` e não se atualizam sozinhos
 * — sem revisitá-los aqui, a tela de revisão (que lê esses campos, não conta
 * `transactions` na hora) mostraria "N linhas importadas" com N desatualizado
 * depois de o usuário excluir uma linha durante a revisão. Por isso a busca,
 * o delete e os dois decrementos acontecem numa `$transaction` só.
 */
export async function deleteImportRow(transactionId: string, userId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const linha = await tx.transaction.findFirst({
      where: { id: transactionId, userId, status: 'PENDENTE_REVISAO' },
      select: { categoryId: true, importId: true },
    })
    if (!linha) return false

    const resultado = await tx.transaction.deleteMany({
      where: { id: transactionId, userId, status: 'PENDENTE_REVISAO' },
    })
    if (resultado.count === 0) return false

    if (linha.importId) {
      await tx.import.update({
        where: { id: linha.importId },
        data: {
          totalImportadas: { decrement: 1 },
          ...(linha.categoryId === null ? { totalRevisao: { decrement: 1 } } : {}),
        },
      })
    }

    return true
  })
}

/**
 * Confirma o lote inteiro numa transação de banco única: as linhas viram
 * CONFIRMADA, o saldo da conta é ajustado pelo líquido (receitas menos
 * despesas) e o import vira CONCLUIDA.
 *
 * O `updateMany` com `status: AGUARDANDO_REVISAO` no where é o que torna a
 * operação idempotente — confirmar duas vezes só ajusta o saldo uma, porque
 * a segunda chamada não encontra o import naquele status.
 *
 * Cartão não tem saldo (fatura é conceito do Sub-projeto 4), então uma
 * importação de fatura só muda status.
 */
export async function confirmImport(importId: string, userId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const marcado = await tx.import.updateMany({
      where: { id: importId, userId, status: 'AGUARDANDO_REVISAO' },
      data: { status: 'CONCLUIDA' },
    })
    if (marcado.count === 0) return false

    const linhas = await tx.transaction.findMany({
      where: { importId, userId, status: 'PENDENTE_REVISAO' },
      select: { valor: true, tipo: true, accountId: true },
    })

    await tx.transaction.updateMany({
      where: { importId, userId, status: 'PENDENTE_REVISAO' },
      data: { status: 'CONFIRMADA' },
    })

    const porConta = new Map<string, number>()
    for (const linha of linhas) {
      if (!linha.accountId) continue
      const delta = linha.tipo === 'RECEITA' ? linha.valor : -linha.valor
      porConta.set(linha.accountId, (porConta.get(linha.accountId) ?? 0) + delta)
    }

    for (const [accountId, delta] of porConta) {
      if (delta === 0) continue
      await tx.account.update({
        where: { id: accountId },
        data: { saldoAtual: { increment: delta } },
      })
    }

    return true
  })
}
