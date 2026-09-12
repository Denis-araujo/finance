import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/db/client'
import { parseNubankExtrato } from '@/lib/import/nubankExtrato'
import { parseNubankFatura } from '@/lib/import/nubankFatura'
import { matchRuleDoTipo } from '@/lib/import/categoryRules'
import { parseInstallmentLabel } from '@/lib/import/parcelamento'
import { filtrarDuplicatas, intervaloDeDatas } from '@/lib/ingest/dedupe'
import { listCategoryRules } from '@/lib/db/categoryRules'
import { findOrCreateInstallment } from '@/lib/db/installments'
import { buscarExistentesNoPeriodo, createImportComLinhas } from '@/lib/db/imports'
import type { DestinoImportacao, LinhaParaGravar } from '@/lib/ingest/types'

const TAMANHO_MAXIMO = 5 * 1024 * 1024

const schemaCampos = z.object({
  tipoImportacao: z.enum(['extrato', 'fatura']),
  destinoId: z.string().min(1),
})

/**
 * Upload é Route Handler e não Server Action porque `multipart/form-data`
 * com arquivo é exatamente o caso que a Fundação (seção 6) reservou para
 * endpoint HTTP de verdade.
 *
 * Todo o trabalho acontece de forma síncrona nesta requisição: extratos
 * pessoais têm centenas de linhas, e uma fila só adicionaria infraestrutura
 * sem resolver um problema real (ver spec, seção 4).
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

  // A detecção de parcelamento só roda em fatura: "Parcela 2/5" num extrato
  // de conta é coincidência textual, e um Installment precisa de um
  // creditCardId, que a importação de extrato não tem.
  //
  // Isso roda ANTES da deduplicação, e não depois: a linha que fica
  // gravada no banco tem a descrição já sem o sufixo " - Parcela N/M"
  // (ver mais abaixo), então a chave de dedupe (`chaveDuplicata`) precisa
  // comparar contra essa MESMA descrição limpa. Se a limpeza acontecesse só
  // depois do dedupe, reimportar a mesma fatura compararia a descrição CRUA
  // (com sufixo) contra o que já está gravado (sem sufixo) — a chave nunca
  // bateria, e cada reimportação duplicaria a compra parcelada em silêncio.
  const linhasComRotulo = resultado.linhas.map((linha) => {
    const installmentLabel =
      tipoImportacao === 'fatura' && destino.creditCardId
        ? parseInstallmentLabel(linha.descricao)
        : null

    if (!installmentLabel) return { ...linha, installmentLabel: null }

    return { ...linha, descricao: installmentLabel.cleanDescription, installmentLabel }
  })

  const intervalo = intervaloDeDatas(linhasComRotulo)
  const existentes = intervalo
    ? await buscarExistentesNoPeriodo(userId, destino, intervalo.de, intervalo.ate)
    : []
  const { novas, duplicadas } = filtrarDuplicatas(linhasComRotulo, existentes)

  const regras = await listCategoryRules(userId)
  // `category.tipo` vem do include de `listCategoryRules` — repassado como
  // `tipoCategoria` porque `matchRuleDoTipo` (lib/import/) não depende de
  // Prisma e não conhece a forma aninhada do relacionamento.
  const regrasComTipo = regras.map((r) => ({ ...r, tipoCategoria: r.category.tipo }))

  // Loop sequencial, não `Promise.all`: `findOrCreateInstallment` é um
  // `findFirst` + `create` sem constraint única por trás, então não é
  // atômico. Duas linhas da MESMA fatura com a mesma chave de agrupamento
  // (cartão, descrição limpa, total de parcelas) — por exemplo, duas
  // parcelas da mesma compra num único arquivo — poderiam passar pelo
  // `findFirst` ao mesmo tempo, nenhuma achar a outra, e ambas criarem um
  // `Installment` novo. Esperar cada chamada terminar antes da próxima
  // fecha essa corrida.
  const linhas: LinhaParaGravar[] = []
  for (const linha of novas) {
    const categoryId = matchRuleDoTipo(linha.descricao, linha.tipo, regrasComTipo)

    if (!linha.installmentLabel || !destino.creditCardId) {
      linhas.push({ ...linha, categoryId })
      continue
    }

    const installmentId = await findOrCreateInstallment({
      userId,
      creditCardId: destino.creditCardId,
      description: linha.installmentLabel.cleanDescription,
      totalCount: linha.installmentLabel.total,
      installmentAmount: linha.valor,
      currentNumber: linha.installmentLabel.current,
      transactionDate: linha.data,
    })

    linhas.push({ ...linha, categoryId, installmentId })
  }

  try {
    const importId = await createImportComLinhas({
      userId,
      nomeArquivo: arquivo.name,
      formato: 'csv',
      destino,
      totalLinhas: resultado.linhas.length + resultado.malformadas,
      linhas,
    })

    return NextResponse.json({
      ok: true,
      importId,
      resumo: {
        importadas: linhas.length,
        duplicadas,
        malformadas: resultado.malformadas,
      },
    })
  } catch (erro) {
    // `createImportComLinhas` é atômica, então uma falha aqui não deixa
    // Import nem Transaction órfãos — mas `findOrCreateInstallment` já
    // rodou (e já fez seu próprio `create`) antes deste try, fora dessa
    // transação. Um `Installment` pode, então, persistir mesmo que a
    // gravação do import falhe logo em seguida. O impacto é baixo:
    // `listInstallments` já filtra parcelamentos sem nenhuma transação
    // CONFIRMADA, e uma importação futura reaproveita o registro em vez de
    // criar outro (mesma chave de agrupamento).
    console.error('Falha ao gravar importação', erro)
    return NextResponse.json(
      { ok: false, error: 'Não foi possível gravar a importação.' },
      { status: 500 },
    )
  }
}
