'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils/cn'
import type { ContaComCartoes } from '@/lib/db/accounts'

type TipoImportacao = 'extrato' | 'fatura'

const CHIP_BASE =
  'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] cursor-pointer transition-colors'
const CHIP_INATIVO = 'bg-field text-ink-soft hover:bg-tab-idle'
const CHIP_ATIVO = 'bg-accent text-white font-semibold'

export function UploadForm({ contas }: { contas: ContaComCartoes[] }) {
  const router = useRouter()
  const inputArquivo = useRef<HTMLInputElement>(null)
  const [tipo, setTipo] = useState<TipoImportacao>('extrato')
  const [destinoId, setDestinoId] = useState<string | null>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const cartoes = useMemo(() => contas.flatMap((c) => c.creditCards), [contas])
  const destinos = tipo === 'extrato' ? contas : cartoes

  function trocarTipo(novo: TipoImportacao) {
    setTipo(novo)
    // O destino escolhido pertence à lista antiga — mantê-lo enviaria um id
    // de conta como se fosse de cartão.
    setDestinoId(null)
    setErro(null)
  }

  async function enviar() {
    if (!destinoId || !arquivo) return

    setEnviando(true)
    setErro(null)

    const dados = new FormData()
    dados.set('arquivo', arquivo)
    dados.set('tipoImportacao', tipo)
    dados.set('destinoId', destinoId)

    try {
      const resposta = await fetch('/api/importacoes/upload', { method: 'POST', body: dados })
      const corpo = await resposta.json()

      if (!corpo.ok) {
        setErro(corpo.error)
        return
      }

      // Duplicadas/malformadas viajam na URL (não no corpo de um POST
      // anterior) porque a tela de revisão é a próxima navegação, um GET
      // de Server Component — query params são o jeito padrão do App
      // Router de carregar esse tipo de estado efêmero na tela seguinte.
      const parametros = new URLSearchParams()
      if (corpo.resumo?.duplicadas > 0) {
        parametros.set('duplicadas', String(corpo.resumo.duplicadas))
      }
      if (corpo.resumo?.malformadas > 0) {
        parametros.set('malformadas', String(corpo.resumo.malformadas))
      }
      const query = parametros.toString()
      router.push(`/importacoes/${corpo.importId}${query ? `?${query}` : ''}`)
    } catch {
      setErro('Não foi possível enviar o arquivo. Tente de novo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5.5 shadow-card">
      <div className="flex flex-col gap-2">
        <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
          O que você vai importar
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => trocarTipo('extrato')}
            className={cn(CHIP_BASE, tipo === 'extrato' ? CHIP_ATIVO : CHIP_INATIVO)}
          >
            Extrato de conta
          </button>
          <button
            type="button"
            onClick={() => trocarTipo('fatura')}
            className={cn(CHIP_BASE, tipo === 'fatura' ? CHIP_ATIVO : CHIP_INATIVO)}
          >
            Fatura de cartão
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase">
          {tipo === 'extrato' ? 'Conta' : 'Cartão'}
        </div>
        {destinos.length === 0 ? (
          <p className="text-[13px] text-ink-soft">
            {tipo === 'extrato' ? 'Nenhuma conta cadastrada.' : 'Nenhum cartão cadastrado.'}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {destinos.map((destino) => (
              <button
                key={destino.id}
                type="button"
                onClick={() => setDestinoId(destino.id)}
                className={cn(CHIP_BASE, destinoId === destino.id ? CHIP_ATIVO : CHIP_INATIVO)}
              >
                {destino.nome}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="arquivo-importacao"
          className="text-[11px] font-semibold tracking-[0.04em] text-ink-faint uppercase"
        >
          Arquivo CSV
        </label>
        <input
          id="arquivo-importacao"
          ref={inputArquivo}
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            setArquivo(e.target.files?.[0] ?? null)
            setErro(null)
          }}
          className="text-[13px] text-ink file:mr-3 file:cursor-pointer file:rounded-control file:border file:border-line file:bg-field file:px-3 file:py-1.5 file:text-[12.5px] file:font-semibold file:text-ink"
        />
      </div>

      {erro && <div className="text-[12.5px] text-danger">{erro}</div>}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={enviar}
          disabled={enviando || !destinoId || !arquivo}
          className="cursor-pointer rounded-control bg-accent px-4.5 py-2.5 text-[13.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {enviando ? 'Importando...' : 'Importar'}
        </button>
      </div>
    </div>
  )
}
