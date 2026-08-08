import Link from 'next/link'
import { Card, CardTitle } from '@/components/ui/Card'

/**
 * Sem BlocoFuturo de propósito. O design desenha "Sincronizar agora" e
 * "Reconectar", mas Open Finance foi descartado na Fundação — isso é
 * decisão, não atraso, e o selo "em breve" é uma promessa (decisão 1 do
 * spec). A seção fica porque tem verdade a dizer: as contas existem, são
 * manuais, e moram em /contas.
 */
export default function ContasSettingsPage() {
  return (
    <Card>
      <CardTitle>Contas e Integrações</CardTitle>
      <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
        O Echo não se conecta a bancos. Suas contas são cadastradas por você e
        alimentadas pela importação de extratos e faturas — é assim que os
        seus dados ficam só na sua máquina.
      </p>
      <Link
        href="/contas"
        className="mt-4 inline-block text-[12.5px] font-semibold text-accent hover:underline"
      >
        Ver minhas contas →
      </Link>
    </Card>
  )
}
