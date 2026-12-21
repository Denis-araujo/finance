import { parseInstallmentLabel, type InstallmentLabel } from '@/lib/import/parcelamento'
import { matchRuleDoTipo } from '@/lib/import/categoryRules'
import type { LinhaImportada } from '@/lib/import/tipos'
import { filtrarDuplicatas, intervaloDeDatas } from './dedupe'
import { normalizeMerchantKey } from './normalization'
import type { ContextoIngestao, LinhaParaGravar, Porta, ResultadoIngestao } from './types'

type LinhaComRotulo = LinhaImportada & { installmentLabel: InstallmentLabel | null }

/**
 * Orquestra o que hoje estava encadeado em
 * `app/api/importacoes/upload/route.ts`: normalização de parcelamento,
 * dedupe, categorização por regra, resolução de parcela e resolução do
 * Merchant de cada linha nova (Fase 1) — devolvendo o
 * que `createImportComLinhas` precisa gravar. Não fala com o banco: toda
 * leitura/escrita entra por `portas`, o que o mantém puro e testável sem
 * HTTP.
 *
 * Extraído na Fase 0 do roadmap de ingestão
 * (docs/superpowers/specs/2026-09-09-pipeline-enriquecimento-design.md).
 * A extração da Fase 0 não mudou comportamento em relação ao route.ts
 * anterior. A Fase 1 acrescentou a resolução do Merchant, também sem mudar
 * nada visível: resposta, dedupe e categorização seguem iguais.
 *
 * Não rejeita nem lança por lógica própria — nenhuma linha bem formada é
 * descartada, toda linha vira `linhasParaGravar` ou conta em `duplicadas` —,
 * mas propaga (sem `try/catch`) qualquer rejeição vinda de `portas.*` (I/O
 * injetado pelo chamador), em vez de engoli-la.
 */
export async function runIngestionPipeline(
  linhas: LinhaImportada[],
  contexto: ContextoIngestao,
  portas: Porta,
): Promise<ResultadoIngestao> {
  // A detecção de parcelamento só roda em fatura: "Parcela 2/5" num extrato
  // de conta é coincidência textual, e um Installment precisa de um
  // creditCardId, que a importação de extrato não tem.
  //
  // Isso roda ANTES da deduplicação, e não depois: a linha que fica gravada
  // no banco tem a descrição já sem o sufixo " - Parcela N/M", então a
  // chave de dedupe precisa comparar contra essa MESMA descrição limpa. Se
  // a limpeza acontecesse só depois do dedupe, reimportar a mesma fatura
  // compararia a descrição CRUA (com sufixo) contra o que já está gravado
  // (sem sufixo) — a chave nunca bateria, e cada reimportação duplicaria a
  // compra parcelada em silêncio.
  const linhasComRotulo: LinhaComRotulo[] = linhas.map((linha) => {
    const installmentLabel =
      contexto.tipoImportacao === 'fatura' && contexto.destino.creditCardId
        ? parseInstallmentLabel(linha.descricao)
        : null

    if (!installmentLabel) return { ...linha, installmentLabel: null }

    return { ...linha, descricao: installmentLabel.cleanDescription, installmentLabel }
  })

  const intervalo = intervaloDeDatas(linhasComRotulo)
  const existentes = intervalo
    ? await portas.buscarExistentesNoPeriodo(
        contexto.userId,
        contexto.destino,
        intervalo.de,
        intervalo.ate,
      )
    : []
  const { novas, duplicadas } = filtrarDuplicatas(linhasComRotulo, existentes)

  const regras = await portas.listUserRules(contexto.userId)

  // Loop sequencial, não `Promise.all`: `findOrCreateInstallment` é um
  // `findFirst` + `create` sem constraint única por trás, então não é
  // atômico. Duas linhas da MESMA fatura com a mesma chave de agrupamento
  // (cartão, descrição limpa, total de parcelas) — por exemplo, duas
  // parcelas da mesma compra num único arquivo — poderiam passar pelo
  // `findFirst` ao mesmo tempo, nenhuma achar a outra, e ambas criarem um
  // `Installment` novo. Esperar cada chamada terminar antes da próxima
  // fecha essa corrida.
  //
  // `findOrCreateMerchant` é diferente: é atômico (unique composto
  // `(userId, merchantKey)` + upsert), então não depende do loop sequencial.
  // O cache por chave, local a esta chamada, só evita uma ida ao banco por
  // linha: cada merchant bate na porta uma única vez por arquivo.
  const merchantsPorChave = new Map<string, string>()
  const linhasParaGravar: LinhaParaGravar[] = []
  for (const linha of novas) {
    const categoryId = matchRuleDoTipo(linha.descricao, linha.tipo, regras)

    // Descrição sem chave utilizável (ex.: só símbolos) fica sem merchant,
    // sem chamar a porta. `linha.descricao` já está sem o sufixo de parcela.
    const merchantKey = normalizeMerchantKey(linha.descricao)
    let merchantId: string | null = null
    if (merchantKey !== null) {
      const emCache = merchantsPorChave.get(merchantKey)
      if (emCache !== undefined) {
        merchantId = emCache
      } else {
        merchantId = await portas.findOrCreateMerchant({
          userId: contexto.userId,
          merchantKey,
          nomeExibicao: linha.descricao,
        })
        merchantsPorChave.set(merchantKey, merchantId)
      }
    }

    if (!linha.installmentLabel || !contexto.destino.creditCardId) {
      linhasParaGravar.push({ ...linha, categoryId, merchantId })
      continue
    }

    const installmentId = await portas.findOrCreateInstallment({
      userId: contexto.userId,
      creditCardId: contexto.destino.creditCardId,
      description: linha.installmentLabel.cleanDescription,
      totalCount: linha.installmentLabel.total,
      installmentAmount: linha.valor,
      currentNumber: linha.installmentLabel.current,
      transactionDate: linha.data,
    })

    linhasParaGravar.push({ ...linha, categoryId, installmentId, merchantId })
  }

  return { linhasParaGravar, duplicadas }
}
