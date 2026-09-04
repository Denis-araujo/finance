import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Bloco desenhado no design mas ainda sem dono implementado. Padrão que este
 * projeto já usou cinco vezes: layout fiel, desabilitado, e o sub-projeto
 * dono preenche depois.
 *
 * Nasceu como função local dentro de NorteView.tsx, no Sub-projeto 6, e saiu
 * de lá quando a tela de Configurações precisou dele em três seções.
 *
 * O selo "em breve" é uma promessa: use este componente só para o que algum
 * sub-projeto futuro vai construir. O que o produto decidiu não ter não
 * aparece na tela (decisão 1 do spec de Configurações).
 */
export function BlocoFuturo({
  titulo,
  descricao,
}: {
  titulo: string
  descricao: string
}) {
  return (
    <Card className="opacity-60">
      <div
        role="group"
        aria-label={titulo}
        aria-disabled="true"
        className="flex items-center justify-between gap-2"
      >
        <CardTitle>{titulo}</CardTitle>
        <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold text-ink-faint">
          em breve
        </span>
      </div>
      <div className="mt-3 text-[13px] text-ink-soft">{descricao}</div>
    </Card>
  )
}
