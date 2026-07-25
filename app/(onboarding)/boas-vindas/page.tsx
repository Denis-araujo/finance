import Link from 'next/link'

const PILARES = [
  { title: 'Prevê', sub: 'o que vem por aí' },
  { title: 'Decide', sub: 'com você, junto' },
  { title: 'Age', sub: 'quando importa' },
]

export default function BoasVindasPage() {
  return (
    <div className="fundo-aurora flex min-h-screen flex-col items-center justify-center bg-canvas px-6 py-10 text-center">
      <div className="gradiente-marca mb-8 flex size-16 animate-float-slow items-center justify-center rounded-hero shadow-[0_10px_30px_-8px_oklch(56%_0.16_275_/_45%)]">
        <svg width="30" height="30" viewBox="0 0 18 18" fill="none">
          <path
            d="M9 2L10.5 7.5L16 9L10.5 10.5L9 16L7.5 10.5L2 9L7.5 7.5L9 2Z"
            fill="white"
          />
        </svg>
      </div>

      <div className="max-w-[560px]">
        <h1 className="mb-4.5 text-[34px] leading-tight font-bold tracking-[-0.025em] text-ink-strong">
          Isto não é um app de controle de gastos.
        </h1>
        <p className="mx-auto max-w-120 text-base leading-relaxed text-ink-soft">
          É um copiloto financeiro: ele entende seu dinheiro, antecipa o que vem
          por aí e te ajuda a decidir o que fazer com ele — todos os dias.
        </p>
      </div>

      <div className="mt-9 flex flex-wrap justify-center gap-2.5">
        {PILARES.map((pilar) => (
          <div
            key={pilar.title}
            className="rounded-xl border border-line bg-surface px-4 py-3 text-left shadow-card"
          >
            <div className="text-[12.5px] font-semibold text-ink">{pilar.title}</div>
            <div className="text-[11px] text-ink-faint">{pilar.sub}</div>
          </div>
        ))}
      </div>

      <Link
        href="/onboarding"
        className="mt-10 rounded-[11px] bg-accent px-[30px] py-3.5 text-[14.5px] font-semibold text-white shadow-accent transition-all hover:bg-accent-hover hover:-translate-y-px"
      >
        Vamos te conhecer
      </Link>
      <div className="mt-3.5 text-[11.5px] text-ink-faint">
        Leva menos de 1 minuto
      </div>
    </div>
  )
}
