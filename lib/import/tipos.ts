/**
 * Uma linha de CSV já validada e convertida para o domínio. `valor` é
 * sempre positivo em centavos — o sinal do arquivo virou `tipo`, conforme
 * a decisão 1 da Fundação (dinheiro é Int em centavos, sinal vem do tipo).
 */
export interface LinhaImportada {
  data: Date
  valor: number
  descricao: string
  tipo: 'RECEITA' | 'DESPESA'
}

/**
 * Resultado tipado em vez de exceção: cabeçalho desconhecido é caso
 * esperado (usuário sobe o arquivo errado), não erro de programação.
 * `malformadas` conta linhas individuais descartadas num arquivo que, no
 * geral, é válido — elas não derrubam a importação inteira.
 */
export type ResultadoParse =
  | { ok: true; linhas: LinhaImportada[]; malformadas: number }
  | { ok: false; erro: string }
