'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils/cn'
import type { Category } from '@prisma/client'
import type { RegraComCategoria } from '@/lib/db/categoryRules'
import { criarRegra, alternarRegraAtiva, excluirRegra } from './regrasActions'

interface RegrasTabProps {
  regras: RegraComCategoria[]
  categorias: Category[]
}

export function RegrasTab({ regras, categorias }: RegrasTabProps) {
  const router = useRouter()
  const [adicionando, setAdicionando] = useState(false)
  const [padrao, setPadrao] = useState('')
  const [categoryId, setCategoryId] = useState(categorias[0]?.id ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function alternarAdicionar() {
    setAdicionando((a) => !a)
    setPadrao('')
    setCategoryId(categorias[0]?.id ?? '')
    setErro(null)
  }

  function executar(acao: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    startTransition(async () => {
      const resultado = await acao()
      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
      setErro(null)
      router.refresh()
    })
  }

  function salvar() {
    executar(async () => {
      const resultado = await criarRegra(padrao, categoryId)
      if (resultado.ok) alternarAdicionar()
      return resultado
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={alternarAdicionar}
          className="cursor-pointer rounded-[9px] border border-line px-3 py-1.75 text-[12px] font-semibold text-ink"
        >
          {adicionando ? 'Cancelar' : '+ Nova regra'}
        </button>
      </div>

      {adicionando && (
        <div className="flex flex-col gap-2.5 rounded-[11px] border border-line bg-field p-3.5">
          <input
            type="text"
            value={padrao}
            onChange={(e) => setPadrao(e.target.value)}
            placeholder="Texto na descrição (ex: uber)"
            className="rounded-[9px] border border-field-line bg-surface px-3 py-2.25 text-[13.5px] text-ink outline-none focus:border-accent"
          />
          <select
            aria-label="Categoria da regra"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="cursor-pointer rounded-[9px] border border-field-line bg-surface px-3 py-2.25 text-[13.5px] text-ink outline-none focus:border-accent"
          >
            {categorias.map((categoria) => (
              <option key={categoria.id} value={categoria.id}>
                {categoria.nome}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={alternarAdicionar}
              className="cursor-pointer rounded-[9px] border border-line px-3.5 py-2 text-[12.5px] font-semibold text-ink"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvar}
              disabled={pending || padrao.trim() === '' || categoryId === ''}
              className="cursor-pointer rounded-[9px] bg-accent px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      )}

      {erro && <div className="text-[12.5px] text-danger">{erro}</div>}

      {regras.length === 0 ? (
        <p className="text-[13px] text-ink-soft">Nenhuma regra ainda.</p>
      ) : (
        <div className="flex flex-col">
          {regras.map((regra) => (
            <div
              key={regra.id}
              className="flex items-center gap-3 border-b border-line py-2.75 last:border-b-0"
            >
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: regra.category.cor }}
              />
              <div className={cn('min-w-0 flex-1', !regra.ativa && 'opacity-50')}>
                <div className="text-[13.5px] text-ink">{regra.padraoDescricao}</div>
                <div className="mt-0.5 text-[11.5px] text-ink-soft">{regra.category.nome}</div>
              </div>
              <button
                type="button"
                aria-label={`${regra.ativa ? 'Desativar' : 'Ativar'} regra ${regra.padraoDescricao}`}
                onClick={() => executar(() => alternarRegraAtiva(regra.id, !regra.ativa))}
                disabled={pending}
                className="cursor-pointer rounded-[9px] border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
              >
                {regra.ativa ? 'Ativa' : 'Inativa'}
              </button>
              <button
                type="button"
                aria-label={`Excluir regra ${regra.padraoDescricao}`}
                onClick={() => executar(() => excluirRegra(regra.id))}
                disabled={pending}
                className="cursor-pointer rounded-[9px] border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
              >
                Excluir
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
