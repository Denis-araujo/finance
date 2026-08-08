import Link from 'next/link'
import { Card, CardTitle } from '@/components/ui/Card'
import { BlocoFuturo } from '@/components/layout/BlocoFuturo'

export default function ImportacoesSettingsPage() {
  return (
    <>
      <Card>
        <CardTitle>Histórico de importações</CardTitle>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
          Todos os arquivos que você já enviou, com quantas transações cada um
          trouxe e o que ficou pendente de revisão.
        </p>
        <Link
          href="/importacoes"
          className="mt-4 inline-block text-[12.5px] font-semibold text-accent hover:underline"
        >
          Ir para o histórico de importações →
        </Link>
      </Card>

      <BlocoFuturo
        titulo="Categorizar automaticamente após importar"
        descricao="Aplicar as categorias sugeridas sem passar pela tela de revisão."
      />
    </>
  )
}
