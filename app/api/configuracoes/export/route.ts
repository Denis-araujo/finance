import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { exportUserData } from '@/lib/db/userData'
import { todayLocal } from '@/lib/utils/todayLocal'

/**
 * Route Handler, e não Server Action, porque o resultado é um arquivo para
 * download — mesma razão que a exportação CSV de /relatorios registrou.
 *
 * Diferente daquela, aqui o recorte é a conta inteira, não o mês corrente: é
 * "meus dados", não um relatório.
 */
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Sessão expirada.' }, { status: 401 })
  }

  const dados = await exportUserData(session.user.id)
  const fileName = `echo-dados-${todayLocal().toISOString().slice(0, 10)}.json`

  // Indentado: o arquivo existe para ser lido por uma pessoa, não só por uma
  // máquina. Conta vazia devolve 200 com as listas vazias — arquivo válido,
  // mesma decisão que o CSV do mês já tomou.
  return new NextResponse(JSON.stringify(dados, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    },
  })
}
