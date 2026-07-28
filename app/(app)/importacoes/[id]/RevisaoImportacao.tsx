'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category, Currency } from '@prisma/client'
import type { ImportComLinhas } from '@/lib/db/imports'
import { formatMoney } from '@/lib/finance/money'
import { groupByDate } from '@/lib/finance/transactions'
import { todayLocal } from '@/lib/utils/todayLocal'
import { recategorizarLinha, excluirLinha, confirmarImportacao } from './actions'

type Linha = ImportComLinhas['transactions'][number]

interface RevisaoImportacaoProps {
  importacao: ImportComLinhas
  categorias: Category[]
  moedaBase: Currency
  duplicadas?: number
  malformadas?: number
}

export function RevisaoImportacao({
  importacao,
  categorias,
  moedaBase,
  duplicadas = 0,
  malformadas = 0,
}: RevisaoImportacaoProps) {
  const router = useRouter()
  const [categorizando, setCategorizando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const grupos = useMemo(
    () => groupByDate(importacao.transactions, todayLocal()),
    [importacao.transactions],
  )
  const concluida = importacao.status === 'CONCLUIDA'

  function recategorizar(transactionId: string, categoryId: string) {
    setCategorizando(null)
    startTransition(async () => {
      const resultado = await recategorizarLinha(transactionId, categoryId)
      if (!resultado.ok) setErro(resultado.error)
      else {
        setErro(null)
        router.refresh()
      }
    })
  }

  function excluir(transactionId: string) {
    startTransition(async () => {
      const resultado = await excluirLinha(transactionId)
      if (!resultado.ok) setErro(resultado.error)
      else {
        setErro(null)
        router.refresh()
      }
    })
  }

  function confirmar() {
    startTransition(async () => {
      const resultado = await confirmarImportacao(importacao.id)
      if (!resultado.ok) setErro(resultado.error)
      else {
        setErro(null)
        router.push('/transacoes')
      }
    })
  }

  return (
    <div className="flex flex-col gap-7">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">
            {importacao.nomeArquivo}
          </h1>
          <p className="mt-0.5 text-sm text-ink-soft">
            {importacao.totalImportadas} de {importacao.totalLinhas} linhas importadas
            {importacao.totalRevisao > 0 && ` · ${importacao.totalRevisao} sem categoria`}
          </p>
        </div>
        {!concluida && (
          <button
            type="button"
            onClick={confirmar}
            disabled={pending}
            className="cursor-pointer rounded-control bg-accent px-4.5 py-2.5 text-[13.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? 'Confirmando...' : 'Confirmar importação'}
          </button>
        )}
      </header>

      {(duplicadas > 0 || malformadas > 0) && (
        <div className="rounded-card border border-line bg-field p-4 text-[12.5px] text-ink-soft">
          {duplicadas > 0 &&
            (duplicadas === 1
              ? '1 linha duplicada foi ignorada. '
              : `${duplicadas} linhas duplicadas foram ignoradas. `)}
          {malformadas > 0 &&
            (malformadas === 1
              ? '1 linha não pôde ser lida.'
              : `${malformadas} linhas não puderam ser lidas.`)}
        </div>
      )}

      {concluida && (
        <div className="rounded-card border border-line bg-surface p-5 text-[13.5px] text-ink-soft shadow-card">
          Importação concluída.
        </div>
      )}

      {erro && <div className="text-[12.5px] text-danger">{erro}</div>}

      {importacao.transactions.length === 0 ? (
        <div className="rounded-card border border-line bg-surface p-5 text-[13.5px] text-ink-soft shadow-card">
          Nenhuma linha para revisar.
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {grupos.map((grupo) => (
            <div key={grupo.dateLabel} className="flex flex-col gap-2">
              <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
                {grupo.dateLabel}
              </div>
              <div className="rounded-card border border-line bg-surface px-5 shadow-card">
                {grupo.items.map((linha) => (
                  <LinhaRevisao
                    key={linha.id}
                    linha={linha}
                    categorias={categorias}
                    moedaBase={moedaBase}
                    somenteLeitura={concluida}
                    categorizando={categorizando === linha.id}
                    onAbrirCategorizar={() => setCategorizando(linha.id)}
                    onFecharCategorizar={() => setCategorizando(null)}
                    onRecategorizar={(categoryId) => recategorizar(linha.id, categoryId)}
                    onExcluir={() => excluir(linha.id)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface LinhaRevisaoProps {
  linha: Linha
  categorias: Category[]
  moedaBase: Currency
  somenteLeitura: boolean
  categorizando: boolean
  onAbrirCategorizar: () => void
  onFecharCategorizar: () => void
  onRecategorizar: (categoryId: string) => void
  onExcluir: () => void
}

function LinhaRevisao({
  linha,
  categorias,
  moedaBase,
  somenteLeitura,
  categorizando,
  onAbrirCategorizar,
  onFecharCategorizar,
  onRecategorizar,
  onExcluir,
}: LinhaRevisaoProps) {
  // Só categorias do mesmo tipo: pendurar categoria de receita numa despesa
  // é recusado por `recategorize` no banco, então oferecer na UI só geraria
  // erro depois do clique.
  const compativeis = categorias.filter((c) => c.tipo === linha.tipo)

  return (
    <div className="flex items-center gap-3.5 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-semibold text-ink">{linha.descricao}</div>
        <div className="relative mt-0.5">
          {somenteLeitura ? (
            <span className="text-[11.5px] text-ink-soft">
              {linha.category?.nome ?? 'Sem categoria'}
            </span>
          ) : (
            <button
              type="button"
              aria-label={`Editar categoria de ${linha.descricao}`}
              onClick={categorizando ? onFecharCategorizar : onAbrirCategorizar}
              className="cursor-pointer text-[11.5px] text-ink-soft underline decoration-dotted"
            >
              {linha.category?.nome ?? 'Sem categoria'}
            </button>
          )}

          {categorizando && (
            <div className="absolute top-6 left-0 z-10 flex max-h-56 flex-col overflow-auto rounded-[11px] border border-line bg-surface py-1 shadow-card">
              {compativeis.map((categoria) => (
                <button
                  key={categoria.id}
                  type="button"
                  aria-label={`Categorizar ${linha.descricao} como ${categoria.nome}`}
                  onClick={() => onRecategorizar(categoria.id)}
                  className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-[12.5px] text-ink hover:bg-field"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: categoria.cor }}
                  />
                  {categoria.nome}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="text-[15px] font-bold tabular-nums text-ink-strong">
        {linha.tipo === 'DESPESA' ? '-' : '+'}
        {formatMoney(linha.valor, moedaBase)}
      </div>

      {!somenteLeitura && (
        <button
          type="button"
          aria-label={`Excluir ${linha.descricao}`}
          onClick={onExcluir}
          className="cursor-pointer rounded-[9px] border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft"
        >
          Excluir
        </button>
      )}
    </div>
  )
}
