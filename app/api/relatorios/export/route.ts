import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { findTransactionsInRange } from '@/lib/db/reports'
import { serializeTransactionsCsv } from '@/lib/finance/csv'
import { startOfMonth, endOfMonth } from '@/lib/finance/period'
import { todayLocal } from '@/lib/utils/todayLocal'

/** Byte order mark UTF-8. Ver o comentário na resposta, abaixo. */
const BOM = '\uFEFF'

/**
 * Route Handler, e não Server Action, porque o resultado é um arquivo para
 * download — espelha o upload da Importação: entra por Route Handler, sai
 * por Route Handler.
 *
 * O recorte é o mês corrente, o mesmo do resto da tela (decisão 3 da spec).
 */
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Sessão expirada.' }, { status: 401 })
  }

  const today = todayLocal()
  const transactions = await findTransactionsInRange(
    session.user.id,
    startOfMonth(today),
    endOfMonth(today),
  )

  const csv = serializeTransactionsCsv(
    transactions.map((transaction) => ({
      date: transaction.date,
      amount: transaction.amount,
      kind: transaction.kind,
      description: transaction.description,
      categoryName: transaction.categoryName,
      accountName: transaction.accountName,
    })),
  )

  const fileName = `transacoes-${today.toISOString().slice(0, 7)}.csv`

  // Mês sem transações devolve 200 com só o cabeçalho, não 204: o navegador
  // ainda baixa um arquivo válido, e o usuário entende que não há dados em
  // vez de achar que o botão quebrou.
  //
  // O BOM é o que faz o Excel abrir "Descrição" e "Alimentação" com a
  // acentuação certa; sem ele o Excel assume a codificação local do sistema.
  // Fica aqui, e não em serializeTransactionsCsv, para a função pura
  // continuar devolvendo CSV limpo e testável.
  return new NextResponse(`${BOM}${csv}`, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    },
  })
}
