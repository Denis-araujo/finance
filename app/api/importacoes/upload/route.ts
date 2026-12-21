import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/db/client'
import { parseNubankExtrato } from '@/lib/import/nubankExtrato'
import { parseNubankFatura } from '@/lib/import/nubankFatura'
import { listCategoryRules } from '@/lib/db/categoryRules'
import { findOrCreateInstallment } from '@/lib/db/installments'
import { findOrCreateMerchant } from '@/lib/db/merchants'
import { buscarExistentesNoPeriodo, createImportComLinhas } from '@/lib/db/imports'
import { runIngestionPipeline } from '@/lib/ingest/pipeline'
import type { DestinoImportacao, Porta } from '@/lib/ingest/types'

const TAMANHO_MAXIMO = 5 * 1024 * 1024

const schemaCampos = z.object({
  tipoImportacao: z.enum(['extrato', 'fatura']),
  destinoId: z.string().min(1),
})

/**
 * Adapta `listCategoryRules` ao formato que `matchRuleDoTipo` espera: achata
 * `category.tipo` (forma aninhada do Prisma) em `tipoCategoria`, para o
 * pipeline puro não precisar conhecer a forma do include.
 */
async function listUserRules(userId: string) {
  const regras = await listCategoryRules(userId)
  return regras.map((r) => ({ ...r, tipoCategoria: r.category.tipo }))
}

/**
 * Implementações reais da `Porta` — as mesmas funções de `lib/db/` que o
 * handler já importava antes da extração do pipeline (Fase 0 do roadmap de
 * ingestão).
 */
const portas: Porta = {
  buscarExistentesNoPeriodo,
  listUserRules,
  findOrCreateInstallment,
  findOrCreateMerchant,
}

/**
 * Upload é Route Handler e não Server Action porque `multipart/form-data`
 * com arquivo é exatamente o caso que a Fundação (seção 6) reservou para
 * endpoint HTTP de verdade.
 *
 * Todo o trabalho acontece de forma síncrona nesta requisição: extratos
 * pessoais têm centenas de linhas, e uma fila só adicionaria infraestrutura
 * sem resolver um problema real (ver spec, seção 4).
 *
 * O adaptador cuida só do que é HTTP/sessão: autenticação, leitura do
 * formulário, checagem de posse e a chamada ao parser. O resto —
 * normalização de parcelamento, dedupe, categorização, resolução de
 * parcela e resolução de Merchant — mora em `runIngestionPipeline` (lib/ingest/), puro e testável
 * sem subir este handler.
 */
export async function POST(request: Request) {
  const sessao = await auth()
  if (!sessao?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Sessão expirada.' }, { status: 401 })
  }
  const userId = sessao.user.id

  const form = await request.formData()
  const arquivo = form.get('arquivo')
  const parsedCampos = schemaCampos.safeParse({
    tipoImportacao: form.get('tipoImportacao'),
    destinoId: form.get('destinoId'),
  })

  if (!parsedCampos.success) {
    return NextResponse.json({ ok: false, error: 'Escolha o tipo e o destino.' }, { status: 400 })
  }
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return NextResponse.json({ ok: false, error: 'Envie um arquivo CSV.' }, { status: 400 })
  }
  if (arquivo.size > TAMANHO_MAXIMO) {
    return NextResponse.json(
      { ok: false, error: 'O arquivo é grande demais (máximo 5 MB).' },
      { status: 400 },
    )
  }

  const { tipoImportacao, destinoId } = parsedCampos.data

  // Checagem de posse antes de qualquer parse: mesma razão de
  // `createTransaction` — a UI só oferece as contas do usuário, mas uma
  // chamada direta ao endpoint não passa pela UI.
  let destino: DestinoImportacao
  if (tipoImportacao === 'extrato') {
    const conta = await prisma.account.count({ where: { id: destinoId, userId } })
    if (conta === 0) {
      return NextResponse.json({ ok: false, error: 'Conta não encontrada.' }, { status: 404 })
    }
    destino = { accountId: destinoId }
  } else {
    const cartao = await prisma.creditCard.count({ where: { id: destinoId, userId } })
    if (cartao === 0) {
      return NextResponse.json({ ok: false, error: 'Cartão não encontrado.' }, { status: 404 })
    }
    destino = { creditCardId: destinoId }
  }

  const conteudo = await arquivo.text()
  const resultado =
    tipoImportacao === 'extrato' ? parseNubankExtrato(conteudo) : parseNubankFatura(conteudo)

  if (!resultado.ok) {
    return NextResponse.json({ ok: false, error: resultado.erro }, { status: 400 })
  }

  const { linhasParaGravar, duplicadas } = await runIngestionPipeline(
    resultado.linhas,
    { userId, destino, tipoImportacao },
    portas,
  )

  try {
    const importId = await createImportComLinhas({
      userId,
      nomeArquivo: arquivo.name,
      formato: 'csv',
      destino,
      totalLinhas: resultado.linhas.length + resultado.malformadas,
      linhas: linhasParaGravar,
    })

    return NextResponse.json({
      ok: true,
      importId,
      resumo: {
        importadas: linhasParaGravar.length,
        duplicadas,
        malformadas: resultado.malformadas,
      },
    })
  } catch (erro) {
    // `createImportComLinhas` é atômica, então uma falha aqui não deixa
    // Import nem Transaction órfãos — mas `findOrCreateInstallment` já
    // rodou (dentro do pipeline) antes deste try, fora dessa transação. Um
    // `Installment` pode, então, persistir mesmo que a gravação do import
    // falhe logo em seguida. O impacto é baixo: `listInstallments` já
    // filtra parcelamentos sem nenhuma transação CONFIRMADA, e uma
    // importação futura reaproveita o registro em vez de criar outro
    // (mesma chave de agrupamento) — ver P5 do roadmap de ingestão.
    console.error('Falha ao gravar importação', erro)
    return NextResponse.json(
      { ok: false, error: 'Não foi possível gravar a importação.' },
      { status: 500 },
    )
  }
}
