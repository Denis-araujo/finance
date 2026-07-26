'use client'

import { useMemo, useState, useTransition } from 'react'
import { cn } from '@/lib/utils/cn'
import { formatMoney } from '@/lib/finance/money'
import {
  FILTROS_VAZIOS,
  filterTransactions,
  groupByDate,
  computeTotals,
  computeCategoryExpenseShares,
  type Filtros,
} from '@/lib/finance/transactions'
import type { TransacaoComRelacoes } from '@/lib/db/transactions'
import type { ContaComCartoes } from '@/lib/db/accounts'
import type { Category, Currency } from '@prisma/client'
import { hojeLocal } from '@/lib/utils/hojeLocal'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { CardEyebrow } from '@/components/ui/Card'
import { recategorizarTransacao } from './actions'
import { NovaTransacaoModal } from './NovaTransacaoModal'

interface TransacoesViewProps {
  transacoesIniciais: TransacaoComRelacoes[]
  categorias: Category[]
  contas: ContaComCartoes[]
  moedaBase: Currency
  nomeUsuario: string
  email: string
}

const CHIP_BASE =
  'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] cursor-pointer transition-colors'
const CHIP_INATIVO = 'bg-field text-ink-soft hover:bg-tab-idle'
const CHIP_ATIVO = 'bg-accent text-white font-semibold'

export function TransacoesView({
  transacoesIniciais,
  categorias,
  contas,
  moedaBase,
  nomeUsuario,
  email,
}: TransacoesViewProps) {
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS)
  const [modalAberto, setModalAberto] = useState(false)
  const [categoriasPainelAberto, setCategoriasPainelAberto] = useState(false)
  const [categorizando, setCategorizando] = useState<string | null>(null)
  const [erroRecategorizacao, setErroRecategorizacao] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  // % de cada categoria sobre o total de despesas — sempre sobre todos os
  // lançamentos, não só o resultado filtrado (é "quanto essa categoria pesa
  // no seu gasto geral", não "no que você está vendo agora").
  const percentualDespesaPorCategoria = useMemo(
    () => computeCategoryExpenseShares(transacoesIniciais),
    [transacoesIniciais],
  )

  const filtradas = useMemo(
    () => filterTransactions(transacoesIniciais, filtros),
    [transacoesIniciais, filtros],
  )
  // Cobre os dois casos — filtro é a própria conta, ou um cartão dela — pra
  // "Cartões desta conta" e o destaque do chip da conta continuarem corretos
  // depois de escolher um cartão específico (mesmo bug do modal de nova
  // transação: considerar só filtros.conta.tipo === 'conta' faz a conta
  // "desmarcar" e a seção de cartões sumir assim que um cartão é escolhido).
  const filtroConta = filtros.conta
  const contaFiltroAtiva = contas.find((c) => {
    if (filtroConta.tipo === 'conta') return c.id === filtroConta.accountId
    if (filtroConta.tipo === 'cartao') return c.creditCards.some((cc) => cc.id === filtroConta.creditCardId)
    return false
  })
  // "Hoje" no calendário local — ver lib/utils/hojeLocal.ts.
  const grupos = useMemo(() => groupByDate(filtradas, hojeLocal()), [filtradas])
  const totais = computeTotals(filtradas)

  function limparFiltros() {
    setFiltros(FILTROS_VAZIOS)
  }

  function recategorizar(transactionId: string, categoryId: string) {
    setCategorizando(null)
    setErroRecategorizacao(null)
    startTransition(async () => {
      const resultado = await recategorizarTransacao(transactionId, categoryId)
      if (!resultado.ok) {
        setErroRecategorizacao(resultado.error)
      }
    })
  }

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Transações"
        subtitulo="Busque, filtre e categorize seus lançamentos"
        nomeUsuario={nomeUsuario}
        email={email}
        acoes={
          <>
            <button
              type="button"
              onClick={() => setCategoriasPainelAberto((aberto) => !aberto)}
              className="cursor-pointer rounded-control border border-line bg-surface px-4.5 py-2.5 text-[13.5px] font-semibold text-ink"
            >
              Categorias e regras
            </button>
            <button
              type="button"
              onClick={() => setModalAberto(true)}
              className="cursor-pointer rounded-control border border-line bg-surface px-4.5 py-2.5 text-[13.5px] font-semibold text-ink"
            >
              + Nova transação
            </button>
          </>
        }
      />

      {categoriasPainelAberto && (
        <section className="flex flex-col gap-3">
          <CardEyebrow>Categorias</CardEyebrow>
          <div className="rounded-card border border-line bg-surface p-5.5 shadow-card">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-[14.5px] font-semibold text-ink">Categorias</div>
              <button
                type="button"
                disabled
                title="Em breve"
                className="cursor-not-allowed rounded-control border border-line px-3 py-1.75 text-[12px] font-semibold text-ink-faint opacity-50"
              >
                + Nova
              </button>
            </div>
            <div className="flex flex-col">
              {categorias.map((cat) => {
                const pct = percentualDespesaPorCategoria.get(cat.id)
                return (
                  <div
                    key={cat.id}
                    className="flex items-center gap-3 border-b border-line py-2.5 last:border-b-0"
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: cat.cor }}
                    />
                    <div className="min-w-0 flex-1 text-[13px] text-ink">{cat.nome}</div>
                    {pct !== undefined && (
                      <div className="text-[11.5px] text-ink-soft">{pct}% dos gastos</div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <CardEyebrow>Filtros</CardEyebrow>
        <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5.5 shadow-card">
          <input
            type="text"
            value={filtros.busca}
            onChange={(e) => setFiltros((f) => ({ ...f, busca: e.target.value }))}
            placeholder="Buscar por descrição..."
            className="w-full rounded-control border border-field-line bg-field px-3.5 py-2.5 text-[13.5px] text-ink outline-none focus:border-accent"
          />

          <div className="flex flex-col gap-2">
            <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
              Categoria
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFiltros((f) => ({ ...f, categoryId: null }))}
                className={cn(CHIP_BASE, filtros.categoryId === null ? CHIP_ATIVO : CHIP_INATIVO)}
              >
                Todas as categorias
              </button>
              {categorias.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFiltros((f) => ({ ...f, categoryId: cat.id }))}
                  className={cn(CHIP_BASE, filtros.categoryId === cat.id ? CHIP_ATIVO : CHIP_INATIVO)}
                >
                  <span className="h-1.75 w-1.75 rounded-full" style={{ background: cat.cor }} />
                  {cat.nome}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-7">
            <div className="flex flex-col gap-2">
              <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                Conta
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFiltros((f) => ({ ...f, conta: { tipo: 'todas' } }))}
                  className={cn(CHIP_BASE, filtros.conta.tipo === 'todas' ? CHIP_ATIVO : CHIP_INATIVO)}
                >
                  Todas as contas
                </button>
                {contas.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setFiltros((f) => ({
                        ...f,
                        conta: {
                          tipo: 'conta',
                          accountId: c.id,
                          creditCardIds: c.creditCards.map((cc) => cc.id),
                        },
                      }))
                    }
                    className={cn(
                      CHIP_BASE,
                      contaFiltroAtiva?.id === c.id ? CHIP_ATIVO : CHIP_INATIVO,
                    )}
                  >
                    {c.nome}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                Tipo
              </div>
              <div className="flex gap-2">
                {(
                  [
                    { valor: null, rotulo: 'Todos os tipos' },
                    { valor: 'RECEITA', rotulo: 'Receita' },
                    { valor: 'DESPESA', rotulo: 'Despesa' },
                  ] as const
                ).map((opcao) => (
                  <button
                    key={opcao.rotulo}
                    type="button"
                    onClick={() => setFiltros((f) => ({ ...f, tipoTransacao: opcao.valor }))}
                    className={cn(
                      CHIP_BASE,
                      filtros.tipoTransacao === opcao.valor ? CHIP_ATIVO : CHIP_INATIVO,
                    )}
                  >
                    {opcao.rotulo}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                Período
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  aria-label="Data de início"
                  value={filtros.periodo.inicio ? filtros.periodo.inicio.toISOString().slice(0, 10) : ''}
                  onChange={(e) =>
                    setFiltros((f) => ({
                      ...f,
                      periodo: {
                        ...f.periodo,
                        inicio: e.target.value ? new Date(e.target.value) : null,
                      },
                    }))
                  }
                  className="rounded-control border border-field-line bg-field px-2.5 py-1.5 text-[12.5px] text-ink outline-none focus:border-accent"
                />
                <span className="text-[12.5px] text-ink-soft">até</span>
                <input
                  type="date"
                  aria-label="Data de fim"
                  value={filtros.periodo.fim ? filtros.periodo.fim.toISOString().slice(0, 10) : ''}
                  onChange={(e) =>
                    setFiltros((f) => ({
                      ...f,
                      periodo: {
                        ...f.periodo,
                        fim: e.target.value ? new Date(e.target.value) : null,
                      },
                    }))
                  }
                  className="rounded-control border border-field-line bg-field px-2.5 py-1.5 text-[12.5px] text-ink outline-none focus:border-accent"
                />
              </div>
            </div>
          </div>

          {(() => {
            if (!contaFiltroAtiva || contaFiltroAtiva.creditCards.length === 0) return null

            return (
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                  Cartões desta conta
                </div>
                <div className="flex flex-wrap gap-2">
                  {contaFiltroAtiva.creditCards.map((cartao) => (
                    <button
                      key={cartao.id}
                      type="button"
                      onClick={() =>
                        setFiltros((f) => ({
                          ...f,
                          conta: { tipo: 'cartao', creditCardId: cartao.id },
                        }))
                      }
                      className={cn(
                        CHIP_BASE,
                        'inline-flex items-center gap-1.25',
                        filtros.conta.tipo === 'cartao' && filtros.conta.creditCardId === cartao.id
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
            )
          })()}
          </div>
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Lançamentos</CardEyebrow>
        <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-6 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="text-[14.5px] font-semibold text-ink">Todos os lançamentos</div>
            <div className="text-[12.5px] text-ink-soft">
              {filtradas.length} lançamento{filtradas.length === 1 ? '' : 's'} · Entradas{' '}
              {formatMoney(totais.totalIn, moedaBase)} · Saídas {formatMoney(totais.totalOut, moedaBase)} ·
              Saldo{' '}
              <span
                className={cn('font-semibold', totais.net >= 0 ? 'text-success' : 'text-danger')}
              >
                {formatMoney(totais.net, moedaBase)}
              </span>
            </div>
          </div>

          {erroRecategorizacao && (
            <div className="text-[12.5px] text-danger">{erroRecategorizacao}</div>
          )}

          {grupos.length === 0 ? (
            <div className="py-10 text-center">
              <p className="mb-3 text-sm text-ink-soft">
                Nenhuma transação encontrada com esses filtros.
              </p>
              <button
                type="button"
                onClick={limparFiltros}
                className="cursor-pointer rounded-full bg-accent-soft px-3.5 py-1.5 text-[12.5px] font-semibold text-accent"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div className="max-h-140 overflow-y-auto">
              {grupos.map((grupo) => (
                <div key={grupo.dateLabel} className="mb-4.5">
                  <div className="sticky top-0 bg-surface py-1 text-[11.5px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                    {grupo.dateLabel}
                  </div>
                  {grupo.items.map((tx) => (
                    <TransacaoRow
                      key={tx.id}
                      transacao={tx}
                      categorias={categorias}
                      moedaBase={moedaBase}
                      categorizando={categorizando === tx.id}
                      onAbrirCategorizar={() => setCategorizando(tx.id)}
                      onFecharCategorizar={() => setCategorizando(null)}
                      onEscolherCategoria={(categoryId) => recategorizar(tx.id, categoryId)}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
          </div>
      </section>

      <NovaTransacaoModal
        aberto={modalAberto}
        onFechar={() => setModalAberto(false)}
        categorias={categorias}
        contas={contas}
        moedaBase={moedaBase}
      />
    </div>
  )
}

interface TransacaoRowProps {
  transacao: TransacaoComRelacoes
  categorias: Category[]
  moedaBase: Currency
  categorizando: boolean
  onAbrirCategorizar: () => void
  onFecharCategorizar: () => void
  onEscolherCategoria: (categoryId: string) => void
}

function TransacaoRow({
  transacao,
  categorias,
  moedaBase,
  categorizando,
  onAbrirCategorizar,
  onFecharCategorizar,
  onEscolherCategoria,
}: TransacaoRowProps) {
  const opcoesCategoria = categorias.filter((c) => c.tipo === transacao.tipo)
  const positivo = transacao.tipo === 'RECEITA'
  const rotuloLocal = transacao.account?.nome ?? transacao.creditCard?.nome ?? ''
  const moeda = transacao.account?.moeda ?? transacao.creditCard?.account.moeda ?? moedaBase

  return (
    <div
      data-testid="linha-transacao"
      className="relative flex items-center gap-2.75 border-b border-line py-2.5 last:border-b-0"
    >
      <div
        className="h-2 w-2 flex-shrink-0 rounded-full"
        style={{ background: transacao.category?.cor ?? 'var(--color-ink-faint)' }}
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-ink">{transacao.descricao}</div>
        <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-ink-soft">
          <button
            type="button"
            onClick={onAbrirCategorizar}
            aria-label={`Editar categoria de ${transacao.descricao}`}
            className="cursor-pointer hover:underline"
          >
            {transacao.category?.nome ?? 'Sem categoria'}
          </button>
          <span>· {rotuloLocal}</span>
        </div>
      </div>
      <div
        className={cn(
          'text-[13px] font-semibold tabular-nums',
          positivo ? 'text-success' : 'text-danger',
        )}
      >
        {positivo ? '+' : '-'} {formatMoney(transacao.valor, moeda)}
      </div>

      {categorizando && (
        <div className="absolute top-8 left-8 z-10 flex min-w-42.5 flex-col gap-0.5 rounded-control border border-line bg-surface p-1.5 shadow-card">
          {opcoesCategoria.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onEscolherCategoria(cat.id)}
              aria-label={`Categorizar ${transacao.descricao} como ${cat.nome}`}
              className="flex cursor-pointer items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-[12.5px] text-ink hover:bg-tab-idle"
            >
              <span className="h-1.75 w-1.75 rounded-full" style={{ background: cat.cor }} />
              {cat.nome}
            </button>
          ))}
          <button
            type="button"
            onClick={onFecharCategorizar}
            className="mt-1 cursor-pointer rounded-control px-2.5 py-1.5 text-left text-[11.5px] text-ink-faint hover:bg-tab-idle"
          >
            Cancelar
          </button>
        </div>
      )}
    </div>
  )
}
