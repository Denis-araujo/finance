import { BlocoFuturo } from '@/components/layout/BlocoFuturo'

export default function NotificacoesSettingsPage() {
  return (
    <>
      <BlocoFuturo
        titulo="Notificações push"
        descricao="Alertas em tempo real no navegador."
      />
      <BlocoFuturo
        titulo="Resumo por e-mail"
        descricao="Receber periodicamente um resumo do seu mês por e-mail."
      />
      <BlocoFuturo
        titulo="Vencimentos de contas"
        descricao="Ser avisado antes de uma fatura ou conta vencer."
      />
      <BlocoFuturo
        titulo="Relatório semanal"
        descricao="Receber toda semana um resumo dos seus gastos."
      />
    </>
  )
}
