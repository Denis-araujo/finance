'use client'

import { useState, useTransition } from 'react'
import { cn } from '@/lib/utils/cn'
import type { Category } from '@prisma/client'
import type { RegraComCategoria } from '@/lib/db/categoryRules'
import { criarCategoria } from './actions'
import { RegrasTab } from './RegrasTab'

interface CategoriasModalProps {
  aberto: boolean
  onFechar: () => void
  categorias: Category[]
  percentualDespesaPorCategoria: Map<string, number>
  regras: RegraComCategoria[]
}

// 6 opções fixas, cobrindo os tons já usados nas categorias padrão
// (vermelho/laranja/roxo/verde) mais rosa e cinza pra completar o seletor.
const CORES_DISPONIVEIS = [
  'oklch(58% 0.16 25)',
  'oklch(50% 0.13 70)',
  'oklch(56% 0.16 275)',
  'oklch(60% 0.13 155)',
  'oklch(55% 0.18 340)',
  'oklch(55% 0.02 260)',
]

export function CategoriasModal({
  aberto,
  onFechar,
  categorias,
  percentualDespesaPorCategoria,
  regras,
}: CategoriasModalProps) {
  const [adicionando, setAdicionando] = useState(false)
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState(CORES_DISPONIVEIS[0])
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [aba, setAba] = useState<'categorias' | 'regras'>('categorias')

  if (!aberto) return null

  function alternarAdicionar() {
    setAdicionando((a) => !a)
    setNome('')
    setCor(CORES_DISPONIVEIS[0])
    setErro(null)
  }

  function salvar() {
    startTransition(async () => {
      const resultado = await criarCategoria({ nome, cor })
      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
      alternarAdicionar()
    })
  }

  function fechar() {
    setAdicionando(false)
    setErro(null)
    setAba('categorias')
    onFechar()
  }

  return (
    <div onClick={fechar} className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-5">
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Categorias e regras"
        className="flex max-h-[85vh] w-full max-w-[480px] flex-col gap-4 overflow-auto rounded-[16px] border border-line bg-surface p-6 shadow-card"
      >
        <div className="text-base font-bold text-ink-strong">Categorias e regras</div>

        <div className="flex gap-1.5 rounded-[9px] bg-field p-1">
          <button
            type="button"
            onClick={() => setAba('categorias')}
            className={cn(
              'flex flex-1 cursor-pointer items-center justify-center rounded-[7px] py-2 text-center text-[13px] transition-colors',
              aba === 'categorias' ? 'bg-accent text-white' : 'text-ink-soft',
            )}
          >
            Categorias
          </button>
          <button
            type="button"
            onClick={() => setAba('regras')}
            className={cn(
              'flex flex-1 cursor-pointer items-center justify-center rounded-[7px] py-2 text-center text-[13px] transition-colors',
              aba === 'regras' ? 'bg-accent text-white' : 'text-ink-soft',
            )}
          >
            Regras automáticas
          </button>
        </div>

        {aba === 'categorias' ? (
          <>
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={alternarAdicionar}
                className="cursor-pointer rounded-[9px] border border-line px-3 py-1.75 text-[12px] font-semibold text-ink"
              >
                {adicionando ? 'Cancelar' : '+ Nova categoria'}
              </button>
            </div>

            {adicionando && (
              <div className="flex flex-col gap-2.5 rounded-[11px] border border-line bg-field p-3.5">
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Nome da categoria"
                  className="rounded-[9px] border border-field-line bg-surface px-3 py-2.25 text-[13.5px] text-ink outline-none focus:border-accent"
                />
                <div className="flex gap-2">
                  {CORES_DISPONIVEIS.map((opcao) => (
                    <button
                      key={opcao}
                      type="button"
                      aria-label={`Cor ${opcao}`}
                      onClick={() => setCor(opcao)}
                      style={{ background: opcao }}
                      className={cn(
                        'size-5.5 shrink-0 cursor-pointer rounded-full',
                        cor === opcao && 'ring-2 ring-ink-strong ring-offset-2 ring-offset-field',
                      )}
                    />
                  ))}
                </div>
                {erro && <div className="text-[12.5px] text-danger">{erro}</div>}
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
                    disabled={pending || !nome.trim()}
                    className="cursor-pointer rounded-[9px] bg-accent px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {pending ? 'Salvando...' : 'Salvar'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col">
              {categorias.map((cat) => {
                const pct = percentualDespesaPorCategoria.get(cat.id) ?? 0
                return (
                  <div key={cat.id} className="flex items-center gap-3 border-b border-line py-2.75 last:border-b-0">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: cat.cor }} />
                    <div className="min-w-0 flex-1 text-[13.5px] text-ink">{cat.nome}</div>
                    <div className="text-[12px] text-ink-soft">{pct}% dos gastos</div>
                  </div>
                )
              })}
            </div>
          </>
        ) : (
          <RegrasTab regras={regras} categorias={categorias} />
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={fechar}
            className="cursor-pointer rounded-[9px] border border-line px-4 py-2.25 text-[13px] font-semibold text-ink"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}
