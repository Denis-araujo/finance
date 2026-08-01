/**
 * O design pinta uma faixa colorida por meta, mas `Goal` não tem campo de
 * cor e uma migration só para isso não se paga (ver spec, decisão 8). A cor
 * sai daqui, indexada pelo id — determinística, então nenhuma meta troca de
 * cor entre um render e outro.
 *
 * Mesma família de valores das categorias padrão (lib/db/categories.ts).
 */
const PALETTE = [
  'oklch(56% 0.16 275)',
  'oklch(60% 0.13 155)',
  'oklch(50% 0.13 70)',
  'oklch(58% 0.16 25)',
  'oklch(56% 0.13 305)',
  'oklch(58% 0.12 195)',
] as const

export function goalColor(id: string): string {
  let hash = 0
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) % PALETTE.length
  }

  return PALETTE[hash]
}
