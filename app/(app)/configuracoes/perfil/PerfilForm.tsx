'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card, CardTitle } from '@/components/ui/Card'
import { PAISES, OBJETIVOS, DIAS_PAGAMENTO } from '@/lib/finance/types'
import type { Currency } from '@/lib/finance/money'
import { salvarPerfil, type PerfilData } from './actions'

const CAMPO_SOMENTE_LEITURA =
  'rounded-control border border-line bg-field px-3.5 py-3 text-[13.5px] text-ink-soft'
const ROTULO = 'text-xs font-medium text-ink-soft'
const SELECT =
  'w-full rounded-control border border-field-line bg-field px-3.5 py-3 text-[13.5px] text-ink outline-none transition-colors focus:border-accent'

export function PerfilForm({
  email,
  moeda,
  inicial,
}: {
  email: string
  moeda: Currency
  inicial: PerfilData
}) {
  const router = useRouter()
  const [dados, setDados] = useState<PerfilData>(inicial)
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)
  const [enviando, setEnviando] = useState(false)

  function alterar<K extends keyof PerfilData>(campo: K, valor: PerfilData[K]) {
    setDados((atual) => ({ ...atual, [campo]: valor }))
    setSalvo(false)
  }

  async function onSubmit() {
    setErro(null)
    setSalvo(false)
    setEnviando(true)
    try {
      // O formulário manda os campos de salário mesmo desmarcado; quem
      // decide gravar nulo é a ação, que é a validação que vale.
      const resultado = await salvarPerfil(dados)
      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
      setSalvo(true)
      router.refresh()
    } catch {
      setErro('Não foi possível salvar agora. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Card>
      <CardTitle>Dados pessoais</CardTitle>

      <div className="mt-4.5 grid gap-4 sm:grid-cols-2">
        <Input
          label="Nome completo"
          value={dados.nome}
          onChange={(e) => alterar('nome', e.target.value)}
        />

        <div className="flex flex-col gap-1.5">
          <span className={ROTULO}>E-mail</span>
          <div className={CAMPO_SOMENTE_LEITURA}>{email}</div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className={ROTULO} htmlFor="perfil-pais">
            País
          </label>
          <select
            id="perfil-pais"
            className={SELECT}
            value={dados.pais}
            onChange={(e) => alterar('pais', e.target.value)}
          >
            {PAISES.map((pais) => (
              <option key={pais.code} value={pais.code}>
                {pais.flag} {pais.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className={ROTULO}>Moeda base</span>
          <div className={CAMPO_SOMENTE_LEITURA}>{moeda}</div>
          <span className="text-[11.5px] text-ink-faint">
            Trocar a moeda não converte os valores já registrados, só mudaria
            o símbolo — por isso ela é definida uma vez, no início.
          </span>
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label className={ROTULO} htmlFor="perfil-objetivo">
            Objetivo principal
          </label>
          <select
            id="perfil-objetivo"
            className={SELECT}
            value={dados.objetivo}
            onChange={(e) => alterar('objetivo', e.target.value as PerfilData['objetivo'])}
          >
            {OBJETIVOS.map((objetivo) => (
              <option key={objetivo.id} value={objetivo.id}>
                {objetivo.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="mt-5 flex cursor-pointer items-center gap-2.5 text-[13px] text-ink">
        <input
          type="checkbox"
          checked={dados.recebeSalarioFixo}
          onChange={(e) => alterar('recebeSalarioFixo', e.target.checked)}
          className="size-4 cursor-pointer accent-accent"
        />
        Recebo um salário fixo
      </label>

      {dados.recebeSalarioFixo && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Input
            label="Salário aproximado"
            value={dados.salarioAproximado}
            onChange={(e) => alterar('salarioAproximado', e.target.value)}
            placeholder="0,00"
          />
          <div className="flex flex-col gap-1.5">
            <label className={ROTULO} htmlFor="perfil-dia">
              Dia de pagamento
            </label>
            <select
              id="perfil-dia"
              className={SELECT}
              value={dados.diaPagamento}
              onChange={(e) => alterar('diaPagamento', e.target.value)}
            >
              <option value="">Prefiro não informar</option>
              {DIAS_PAGAMENTO.map((dia) => (
                <option key={dia} value={dia}>
                  {dia}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {erro && (
        <p role="alert" className="mt-4 text-[12.5px] text-danger">
          {erro}
        </p>
      )}
      {salvo && <p className="mt-4 text-[12.5px] text-ink-soft">Alterações salvas.</p>}

      <Button className="mt-5 self-start" onClick={onSubmit} disabled={enviando}>
        Salvar alterações
      </Button>
    </Card>
  )
}
