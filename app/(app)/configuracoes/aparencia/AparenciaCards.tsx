'use client'

import { useTheme } from '@/components/ui/ThemeProvider'
import { cn } from '@/lib/utils/cn'

/**
 * Os dois cartões de tema do design. É a única superfície das Configurações
 * que não fala com o servidor: o tema vive no localStorage (decisão 4 do
 * spec), e o ThemeProvider é o único ponto que conhece a origem do valor.
 */
export function AparenciaCards() {
  const { theme, setTheme } = useTheme()

  // As cores das amostras são fixas, não tokens do tema. Um token como
  // `bg-canvas` inverte junto com o tema, e o cartão "Claro" passaria a
  // exibir um retângulo escuro quando o modo escuro estivesse ativo — o
  // oposto do que a amostra promete. Os valores são os mesmos que
  // app/globals.css usa para `--color-canvas` em cada tema.
  const opcoes = [
    {
      valor: 'light' as const,
      label: 'Claro',
      amostra: 'bg-[oklch(97.6%_0.005_250)] border-[oklch(90%_0.008_250)]',
    },
    {
      valor: 'dark' as const,
      label: 'Escuro',
      amostra: 'bg-[oklch(19%_0.014_262)] border-[oklch(30%_0.016_262)]',
    },
  ]

  return (
    <div className="flex flex-col gap-3.5 sm:flex-row">
      {opcoes.map((opcao) => {
        const ativo = theme === opcao.valor
        return (
          <button
            key={opcao.valor}
            type="button"
            aria-pressed={ativo}
            onClick={() => setTheme(opcao.valor)}
            className={cn(
              'flex-1 cursor-pointer rounded-card border p-5 text-left transition-colors',
              ativo
                ? 'border-accent bg-accent-soft'
                : 'border-line bg-surface hover:border-field-line',
            )}
          >
            <div className={cn('mb-3.5 h-16 w-full rounded-control border', opcao.amostra)} />
            <div className="text-[13.5px] font-semibold text-ink">{opcao.label}</div>
          </button>
        )
      })}
    </div>
  )
}
