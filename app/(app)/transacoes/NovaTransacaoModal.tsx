'use client'

import { useState, useTransition } from 'react'
import { cn } from '@/lib/utils/cn'
import type { Category, Currency } from '@prisma/client'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { MOEDAS } from '@/lib/finance/types'
import { todayLocal } from '@/lib/utils/todayLocal'
import { criarTransacao } from './actions'

interface NovaTransacaoModalProps {
  aberto: boolean
  onFechar: () => void
  categorias: Category[]
  contas: ContaComCartoes[]
  moedaBase: Currency
}

type Destino = { tipo: 'conta'; accountId: string } | { tipo: 'cartao'; creditCardId: string }

const CHIP_BASE = 'rounded-full px-3 py-1.5 text-[12.5px] cursor-pointer transition-colors'
const CHIP_ATIVO = 'bg-accent font-semibold text-white'
const CHIP_INATIVO = 'bg-field text-ink-soft'

function hoje(): string {
  return todayLocal().toISOString().slice(0, 10)
}

function separadoresPorMoeda(moeda: Currency): { decimal: string; milhar: string } {
  const decimal = moeda === 'USD' || moeda === 'GBP' ? '.' : ','
  return { decimal, milhar: decimal === ',' ? '.' : ',' }
}

/**
 * Formata em tempo real enquanto o usuário digita: separador de milhar no
 * inteiro, decimal preservado exatamente como digitado (sem forçar ",00"
 * no meio da digitação — isso fica pra `normalizarValorAoSair`).
 */
function formatarValorEnquantoDigita(valor: string, moeda: Currency): string {
  const { decimal, milhar } = separadoresPorMoeda(moeda)
  const limpo = valor.replace(new RegExp(`[^0-9\\${decimal}]`, 'g'), '')

  const indice = limpo.indexOf(decimal)
  const parteInteira = indice === -1 ? limpo : limpo.slice(0, indice)
  const parteDecimalBruta =
    indice === -1 ? null : limpo.slice(indice + 1).replace(new RegExp(`\\${decimal}`, 'g'), '')

  const inteiroFormatado = parteInteira
    .replace(/^0+(?=\d)/, '')
    .replace(/\B(?=(\d{3})+(?!\d))/g, milhar)

  if (parteDecimalBruta === null) return inteiroFormatado
  return `${inteiroFormatado}${decimal}${parteDecimalBruta.slice(0, 2)}`
}

/**
 * Ao sair do campo, garante duas casas decimais — completa com zeros quem
 * não digitou centavos (ex: "1.200" vira "1.200,00"), sem interferir
 * enquanto o usuário ainda está digitando.
 */
function normalizarValorAoSair(valor: string, moeda: Currency): string {
  if (valor.trim() === '') return valor

  const { decimal } = separadoresPorMoeda(moeda)
  if (!valor.includes(decimal)) return `${valor}${decimal}00`

  const [inteiro, decimalDigitado = ''] = valor.split(decimal)
  return `${inteiro}${decimal}${decimalDigitado.padEnd(2, '0').slice(0, 2)}`
}

export function NovaTransacaoModal({
  aberto,
  onFechar,
  categorias,
  contas,
  moedaBase,
}: NovaTransacaoModalProps) {
  const [tipo, setTipo] = useState<'RECEITA' | 'DESPESA'>('DESPESA')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState('')
  const [data, setData] = useState(hoje())
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [destino, setDestino] = useState<Destino | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (!aberto) return null

  const categoriasDoTipo = categorias.filter((c) => c.tipo === tipo)
  // Cobre os dois casos — destino é a própria conta, ou um cartão dela —
  // pra "Cartões desta conta" continuar visível depois de escolher um
  // cartão específico. Se isso só considerasse `destino.tipo === 'conta'`,
  // selecionar um cartão troca o destino para 'cartao' e a seção inteira
  // (com o cartão recém-clicado) some da tela na mesma hora.
  const contaSelecionada = contas.find((c) => {
    if (destino?.tipo === 'conta') return c.id === destino.accountId
    if (destino?.tipo === 'cartao') return c.creditCards.some((cc) => cc.id === destino.creditCardId)
    return false
  })

  // A moeda do lançamento é a da conta (ou a da conta do cartão) escolhida,
  // não a moeda base do perfil: `parseMoney` interpreta separadores de
  // acordo com a moeda, então enviar a moeda errada faria "150,00" virar
  // 15.000 numa conta em dólar. Cai na moeda base enquanto nada foi escolhido.
  const moedaEfetiva: Currency = contaSelecionada?.moeda ?? moedaBase
  const simboloEfetivo = MOEDAS.find((m) => m.code === moedaEfetiva)?.symbol
  const placeholderValor = moedaEfetiva === 'BRL' || moedaEfetiva === 'EUR' ? '0,00' : '0.00'

  function limpar() {
    setTipo('DESPESA')
    setDescricao('')
    setValor('')
    setData(hoje())
    setCategoryId(null)
    setDestino(null)
    setErro(null)
  }

  function fechar() {
    limpar()
    onFechar()
  }

  function confirmar() {
    if (!destino) {
      setErro('Escolha uma conta ou um cartão.')
      return
    }

    startTransition(async () => {
      const resultado = await criarTransacao({
        descricao,
        valor,
        data,
        tipo,
        categoryId,
        accountId: destino.tipo === 'conta' ? destino.accountId : null,
        creditCardId: destino.tipo === 'cartao' ? destino.creditCardId : null,
        moeda: moedaEfetiva,
      })

      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }

      fechar()
    })
  }

  return (
    <div onClick={fechar} className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-5">
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Nova transação"
        className="flex w-full max-w-[480px] flex-col gap-4 rounded-[16px] border border-line bg-surface p-6 shadow-card"
      >
        <div className="text-base font-bold text-ink-strong">Nova transação</div>

        <div className="flex gap-2">
          {(['DESPESA', 'RECEITA'] as const).map((opcao) => (
            <button
              key={opcao}
              type="button"
              onClick={() => {
                setTipo(opcao)
                setCategoryId(null)
              }}
              className={cn(
                'flex-1 rounded-[9px] px-3 py-2 text-center text-[13px] cursor-pointer transition-colors',
                tipo === opcao ? CHIP_ATIVO : CHIP_INATIVO,
              )}
            >
              {opcao === 'DESPESA' ? 'Despesa' : 'Receita'}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
            Descrição
          </label>
          <input
            type="text"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex: Mercado, Uber, Freela"
            className="rounded-[9px] border border-field-line bg-field px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-accent"
          />
        </div>

        <div className="flex gap-3">
          <div className="flex flex-1 flex-col gap-1.5">
            <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
              Valor{simboloEfetivo ? ` (${simboloEfetivo})` : ''}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(formatarValorEnquantoDigita(e.target.value, moedaEfetiva))}
              onBlur={() => setValor((atual) => normalizarValorAoSair(atual, moedaEfetiva))}
              placeholder={placeholderValor}
              className="rounded-[9px] border border-field-line bg-field px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-accent"
            />
          </div>
          <div className="flex flex-1 flex-col gap-1.5">
            <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
              Data
            </label>
            <input
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              className="rounded-[9px] border border-field-line bg-field px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-accent"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
            Categoria
          </label>
          <div className="flex flex-wrap gap-2">
            {categoriasDoTipo.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryId(cat.id)}
                className={cn(CHIP_BASE, categoryId === cat.id ? CHIP_ATIVO : CHIP_INATIVO)}
              >
                {cat.nome}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
            Conta
          </label>
          <div className="flex flex-wrap gap-2">
            {contas.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setDestino({ tipo: 'conta', accountId: c.id })
                  setValor('')
                }}
                className={cn(
                  CHIP_BASE,
                  // Fica destacada tanto quando ela mesma é o destino quanto
                  // quando um cartão dela é — o cartão pertence à conta, não
                  // faz sentido a conta "desmarcar" ao escolher um dos cartões.
                  contaSelecionada?.id === c.id ? CHIP_ATIVO : CHIP_INATIVO,
                )}
              >
                {c.nome}
              </button>
            ))}
          </div>

          {contaSelecionada && contaSelecionada.creditCards.length > 0 && (
            <div className="mt-1 flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                Cartões desta conta
              </label>
              <div className="flex flex-wrap gap-2">
                {contaSelecionada.creditCards.map((cartao) => (
                  <button
                    key={cartao.id}
                    type="button"
                    onClick={() => {
                      setDestino({ tipo: 'cartao', creditCardId: cartao.id })
                      setValor('')
                    }}
                    className={cn(
                      CHIP_BASE,
                      'inline-flex items-center gap-1.25',
                      destino?.tipo === 'cartao' && destino.creditCardId === cartao.id
                        ? CHIP_ATIVO
                        : CHIP_INATIVO,
                    )}
                  >
                    <svg
                      width="11"
                      height="9"
                      viewBox="0 0 18 14"
                      fill="none"
                      className="shrink-0 opacity-80"
                    >
                      <rect x="1" y="1" width="16" height="12" rx="2" stroke="currentColor" strokeWidth="1.4" />
                      <path d="M1 5H17" stroke="currentColor" strokeWidth="1.4" />
                    </svg>
                    {cartao.nome}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {erro && <div className="text-[12.5px] text-danger">{erro}</div>}

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={fechar}
            className="cursor-pointer rounded-[9px] border border-line px-4 py-2.25 text-[13px] font-semibold text-ink"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={pending}
            className="cursor-pointer rounded-[9px] bg-accent px-4 py-2.25 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? 'Adicionando...' : 'Adicionar'}
          </button>
        </div>
      </div>
    </div>
  )
}
