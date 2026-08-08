import { Card, CardTitle } from '@/components/ui/Card'
import { AparenciaCards } from './AparenciaCards'

export default function AparenciaSettingsPage() {
  return (
    <Card>
      <CardTitle>Tema</CardTitle>
      <p className="mt-1 mb-4 text-[12.5px] text-ink-soft">
        Escolha como o produto aparece para você. A escolha vale neste
        navegador.
      </p>
      <AparenciaCards />
    </Card>
  )
}
