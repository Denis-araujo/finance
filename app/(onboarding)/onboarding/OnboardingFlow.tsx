'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  proximoPasso, passoAnterior, indiceDoPasso, PASSOS,
  type PassoOnboarding,
} from '@/lib/onboarding/steps'
import { MOEDAS, PAISES, DIAS_PAGAMENTO, OBJETIVOS } from '@/lib/finance/types'
import type { Currency } from '@/lib/finance/money'
import { cn } from '@/lib/utils/cn'
import { salvarPerfil, type DadosOnboarding } from '../actions'

/** Mesma união que a Server Action valida — evita divergência entre os dois. */
type Objetivo = DadosOnboarding['objetivo']

const EYEBROW =
  'mb-3.5 text-[11px] font-semibold tracking-[0.08em] text-accent uppercase'
const PERGUNTA =
  'mb-9 text-[28px] font-bold tracking-[-0.02em] text-ink-strong'
const CAMPO_LINHA =
  'w-full border-0 border-b-2 border-field-line bg-transparent px-1 pt-2 pb-3.5 text-center text-[22px] font-semibold text-ink outline-none focus:border-accent'
const CTA =
  'mt-9 rounded-[11px] bg-accent px-8 py-3.5 text-sm font-semibold text-white shadow-accent transition-all hover:not-disabled:bg-accent-hover disabled:cursor-not-allowed disabled:bg-[oklch(80%_0.01_260)] disabled:shadow-none'
const OPCAO =
  'flex cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] border-line bg-surface px-4.5 py-3.5 text-left text-[13.5px] font-semibold text-ink transition-all hover:border-accent disabled:cursor-not-allowed disabled:opacity-50'
const OPCAO_SELECIONADA = 'border-accent bg-accent-soft'
const OPCAO_CENTRADA = 'min-w-21 justify-center'

interface Estado {
  nome: string
  moedaBase: Currency | null
  pais: string | null
  objetivo: Objetivo | null
  recebeSalarioFixo: boolean | null
  salarioAproximado: string
  diaPagamento: string
}

const INICIAL: Estado = {
  nome: '', moedaBase: null, pais: null, objetivo: null,
  recebeSalarioFixo: null, salarioAproximado: '', diaPagamento: '',
}

export function OnboardingFlow() {
  const [passo, setPasso] = useState<PassoOnboarding>('nome')
  const [estado, setEstado] = useState<Estado>(INICIAL)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, startTransition] = useTransition()
  const router = useRouter()

  /**
   * Guarda o id do timer de auto-avanço pendente (seleções em grade e
   * seleção de salário). Sem isso, um clique em "← Voltar" antes dos 300ms
   * não cancela o timer — ele dispara depois e empurra o usuário de volta
   * para frente, sobrescrevendo a navegação manual.
   */
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [])

  const contexto = { recebeSalarioFixo: estado.recebeSalarioFixo ?? false }

  function avancar(de: PassoOnboarding = passo) {
    setPasso(proximoPasso(de, contexto))
  }

  function voltar() {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    setPasso(passoAnterior(passo, contexto))
  }

  /**
   * Seleções em grade avançam sozinhas após um instante — o atraso deixa o
   * usuário ver o que escolheu antes da tela trocar. Mesmo comportamento
   * do design.
   */
  function selecionarEAvancar(mudanca: Partial<Estado>) {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setEstado((s) => ({ ...s, ...mudanca }))
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null
      avancar()
    }, 300)
  }

  function selecionarSalario(recebe: boolean) {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setEstado((s) => ({ ...s, recebeSalarioFixo: recebe }))
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null
      setPasso(proximoPasso('salario', { recebeSalarioFixo: recebe }))
    }, 300)
  }

  function concluir() {
    setErro(null)
    startTransition(async () => {
      const resultado = await salvarPerfil({
        nome: estado.nome,
        pais: estado.pais ?? 'BR',
        moedaBase: estado.moedaBase ?? 'BRL',
        objetivo: estado.objetivo ?? 'ORGANIZAR',
        recebeSalarioFixo: estado.recebeSalarioFixo ?? false,
        salarioAproximado: estado.salarioAproximado,
        diaPagamento: estado.diaPagamento,
      })

      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
      setPasso('concluido')
    })
  }

  const simboloMoeda =
    MOEDAS.find((m) => m.code === estado.moedaBase)?.symbol ?? 'R$'

  return (
    <div className="relative flex min-h-screen flex-col items-center bg-canvas px-6 pt-[70px] pb-10">
      {passo !== 'concluido' && (
        <>
          <button
            type="button"
            onClick={voltar}
            className="absolute top-7 left-8 cursor-pointer text-[12.5px] font-medium text-ink-soft"
          >
            ← Voltar
          </button>
          <div
            role="progressbar"
            aria-valuenow={indiceDoPasso(passo) + 1}
            aria-valuemax={PASSOS.length}
            className="mb-14 flex gap-1.5"
          >
            {PASSOS.map((p, i) => (
              <span
                key={p}
                className={cn(
                  'h-1.5 w-1.5 rounded-full bg-field-line transition-all duration-300',
                  i <= indiceDoPasso(passo) && 'bg-accent',
                  i === indiceDoPasso(passo) && 'w-5.5',
                )}
              />
            ))}
          </div>
        </>
      )}

      <div className="w-full max-w-130 animate-fade-up text-center">
        {passo === 'nome' && (
          <>
            <div className={EYEBROW}>Vamos nos conhecer</div>
            <h1 className={PERGUNTA}>Como podemos te chamar?</h1>
            <input
              className={CAMPO_LINHA}
              placeholder="Seu nome"
              value={estado.nome}
              autoFocus
              onChange={(e) => setEstado((s) => ({ ...s, nome: e.target.value }))}
            />
            <button
              type="button"
              className={CTA}
              disabled={!estado.nome.trim()}
              onClick={() => avancar()}
            >
              Continuar
            </button>
          </>
        )}

        {passo === 'moeda' && (
          <>
            <div className={EYEBROW}>Moeda</div>
            <h1 className={PERGUNTA}>Em qual moeda você pensa seu dinheiro?</h1>
            <div className="flex flex-wrap justify-center gap-2.5">
              {MOEDAS.map((moeda) => (
                <button
                  key={moeda.code}
                  type="button"
                  className={cn(
                    OPCAO,
                    OPCAO_CENTRADA,
                    estado.moedaBase === moeda.code && OPCAO_SELECIONADA,
                  )}
                  onClick={() => selecionarEAvancar({ moedaBase: moeda.code })}
                >
                  {moeda.symbol} {moeda.code}
                </button>
              ))}
            </div>
          </>
        )}

        {passo === 'pais' && (
          <>
            <div className={EYEBROW}>Localização</div>
            <h1 className={PERGUNTA}>{estado.nome}, onde você mora?</h1>
            <div className="grid grid-cols-2 gap-2.5">
              {PAISES.map((pais) => (
                <button
                  key={pais.code}
                  type="button"
                  className={cn(
                    OPCAO,
                    estado.pais === pais.code && OPCAO_SELECIONADA,
                  )}
                  onClick={() => selecionarEAvancar({ pais: pais.code })}
                >
                  <span>{pais.flag}</span> {pais.label}
                </button>
              ))}
            </div>
          </>
        )}

        {passo === 'objetivo' && (
          <>
            <div className={EYEBROW}>Objetivo</div>
            <h1 className={PERGUNTA}>Qual é o seu maior objetivo agora?</h1>
            <div className="flex flex-col gap-2.5">
              {OBJETIVOS.map((objetivo) => (
                <button
                  key={objetivo.id}
                  type="button"
                  className={cn(
                    OPCAO,
                    estado.objetivo === objetivo.id && OPCAO_SELECIONADA,
                  )}
                  // `objetivo.id` já é da união correta: OBJETIVOS é `as const`
                  onClick={() => selecionarEAvancar({ objetivo: objetivo.id })}
                >
                  {objetivo.label}
                </button>
              ))}
            </div>
          </>
        )}

        {passo === 'salario' && (
          <>
            <div className={EYEBROW}>Renda</div>
            <h1 className={PERGUNTA}>Você recebe um salário mensal fixo?</h1>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                className={cn(
                  OPCAO,
                  OPCAO_CENTRADA,
                  estado.recebeSalarioFixo === true && OPCAO_SELECIONADA,
                )}
                onClick={() => selecionarSalario(true)}
              >
                Sim
              </button>
              <button
                type="button"
                className={cn(
                  OPCAO,
                  OPCAO_CENTRADA,
                  estado.recebeSalarioFixo === false && OPCAO_SELECIONADA,
                )}
                onClick={() => selecionarSalario(false)}
              >
                Não, é variável
              </button>
            </div>
          </>
        )}

        {passo === 'valor' && (
          <>
            <div className={EYEBROW}>Renda</div>
            <h1 className={PERGUNTA}>Qual o valor aproximado do seu salário?</h1>
            <div className="flex items-baseline justify-center gap-2">
              <span className="text-[22px] font-semibold text-ink-soft">
                {simboloMoeda}
              </span>
              <input
                className={cn(CAMPO_LINHA, 'w-55')}
                placeholder="0,00"
                inputMode="decimal"
                value={estado.salarioAproximado}
                autoFocus
                onChange={(e) =>
                  setEstado((s) => ({ ...s, salarioAproximado: e.target.value }))
                }
              />
            </div>
            <div className="mt-2.5 text-[11.5px] text-ink-faint">
              Uma estimativa já ajuda — dá pra ajustar depois
            </div>
            <button
              type="button"
              className={CTA}
              disabled={!estado.salarioAproximado.trim()}
              onClick={() => avancar()}
            >
              Continuar
            </button>
          </>
        )}

        {passo === 'pagamento' && (
          <>
            <div className={EYEBROW}>Renda</div>
            <h1 className={PERGUNTA}>Qual dia você costuma receber?</h1>
            <div className="flex flex-wrap justify-center gap-2.5">
              {DIAS_PAGAMENTO.map((dia) => (
                <button
                  key={dia}
                  type="button"
                  className={cn(
                    OPCAO,
                    OPCAO_CENTRADA,
                    estado.diaPagamento === dia && OPCAO_SELECIONADA,
                  )}
                  onClick={() => selecionarEAvancar({ diaPagamento: dia })}
                >
                  {dia}
                </button>
              ))}
            </div>
          </>
        )}

        {passo === 'conectar' && (
          <>
            <div className={EYEBROW}>Quase lá</div>
            <h1 className={PERGUNTA}>Quer conectar seus bancos agora?</h1>
            <div className="flex flex-col gap-2.5">
              <button type="button" className={OPCAO} disabled title="Em breve">
                Conectar bancos — em breve
              </button>
              <button
                type="button"
                className={OPCAO}
                onClick={concluir}
                disabled={pendente}
              >
                {pendente ? 'Salvando…' : 'Prefiro fazer isso depois'}
              </button>
            </div>
            {erro && (
              <div role="alert" className="mt-3.5 text-[11.5px] text-danger">
                {erro}
              </div>
            )}
          </>
        )}

        {passo === 'concluido' && (
          <>
            <div className="mx-auto mb-7 flex size-16 animate-pop-in items-center justify-center rounded-hero bg-[oklch(60%_0.13_155_/_14%)]">
              <svg width="30" height="30" viewBox="0 0 18 18" fill="none">
                <path
                  d="M4 9.5L7.2 12.7L14.5 5"
                  stroke="oklch(45% 0.14 155)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h1 className={PERGUNTA}>Prontinho, {estado.nome}.</h1>
            <p className="mx-auto max-w-105 text-[14.5px] leading-relaxed text-ink-soft">
              Seu Echo já sabe o essencial sobre você. Quando quiser, é só
              conectar suas contas nas configurações para liberar todo o
              potencial dele.
            </p>
            <button
              type="button"
              className={CTA}
              onClick={() => router.push('/dashboard')}
            >
              Ir para o Dashboard
            </button>
          </>
        )}
      </div>
    </div>
  )
}
