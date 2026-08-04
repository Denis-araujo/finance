import { daysUntil } from '@/lib/finance/invoice'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { CardInsightInput, Insight } from './types'

/** Limiares escolhidos, não derivados — ficam num lugar só. */
const HIGH_USAGE_PCT = 50
const DUE_SOON_DAYS = 5

const SURFACES = ['cartoes', 'norte'] as const

/** Texto do prazo. "em 0 dias" e "em 1 dias" soam errados em português. */
function prazoLabel(dias: number): string {
  if (dias === 0) return 'vence hoje'
  if (dias === 1) return 'vence amanhã'
  return `vence em ${dias} dias`
}

/**
 * Acumula múltiplos insights independentes sobre cartões, diferentemente de
 * budgetInsights que é uma cascata. Cartão cheio, folga de crédito e fatura
 * próxima são fatos que coexistem — cada um merece um insight próprio.
 */
export function cardInsights(
  cards: CardInsightInput[],
  today: Date,
  currency: Currency,
): Insight[] {
  if (cards.length === 0) return []

  const insights: Insight[] = []

  const busiest = [...cards].sort((a, b) => b.usagePct - a.usagePct)[0]
  insights.push(
    busiest.usagePct >= HIGH_USAGE_PCT
      ? {
          id: 'card-limite-alto',
          surfaces: [...SURFACES],
          tone: 'atencao',
          text: `${busiest.cardName} já usou ${busiest.usagePct}% do limite — vale acompanhar de perto.`,
        }
      : {
          id: 'card-limite-folgado',
          surfaces: [...SURFACES],
          tone: 'positivo',
          text: `Nenhum cartão está perto do limite este mês. ${busiest.cardName} é o mais usado, com ${busiest.usagePct}%.`,
        },
  )

  // Superlativo exige ao menos dois cartões para comparar — com um só, a
  // frase repete "card-limite-alto"/"card-limite-folgado" sem dizer nada
  // novo. `available > 0` evita "mais limite disponível: -R$ 200,00" quando
  // todos os cartões estão estourados (available não é travado em zero).
  const roomiest = [...cards].sort((a, b) => b.available - a.available)[0]
  if (cards.length > 1 && roomiest.available > 0) {
    insights.push({
      id: 'card-folga',
      surfaces: [...SURFACES],
      tone: 'neutro',
      text: `${roomiest.cardName} é o cartão com mais limite disponível: ${formatMoney(roomiest.available, currency)}.`,
    })
  }

  // Filtra faturas não vencidas e ordena por vencimento mais próximo.
  const notYetDue = [...cards]
    .map((card) => ({ card, dias: daysUntil(card.dueOn, today) }))
    .filter(({ dias }) => dias >= 0)
    .sort(({ dias: diasA }, { dias: diasB }) => diasA - diasB)

  if (notYetDue.length > 0) {
    const { card: nextDue, dias } = notYetDue[0]
    if (dias <= DUE_SOON_DAYS) {
      insights.push({
        id: 'card-fatura-proxima',
        surfaces: [...SURFACES],
        tone: 'atencao',
        text: `A fatura do ${nextDue.cardName} ${prazoLabel(dias)}.`,
      })
    }
  }

  return insights
}
