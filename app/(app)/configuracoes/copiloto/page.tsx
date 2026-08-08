import { BlocoFuturo } from '@/components/layout/BlocoFuturo'

/**
 * O spec de Norte (Sub-projeto 6) empurrou estas configurações "para o
 * sub-projeto dela". Ele passa a existir aqui — e a resposta, por ora, é que
 * não há o que configurar: as regras do Echo são determinísticas e não têm
 * tom, e não existe briefing nem detecção de assinatura ociosa.
 */
export default function CopilotoSettingsPage() {
  return (
    <>
      <BlocoFuturo
        titulo="Tom de comunicação"
        descricao="Escolher se o Echo fala de forma direta, equilibrada ou detalhada."
      />
      <BlocoFuturo
        titulo="Insights proativos"
        descricao="Deixar o Echo analisar seus dados sozinho e avisar quando encontrar algo relevante."
      />
      <BlocoFuturo
        titulo="Briefing diário"
        descricao="Receber um resumo do seu dinheiro ao abrir o produto."
      />
      <BlocoFuturo
        titulo="Alertas de assinaturas ociosas"
        descricao="Ser avisado quando uma assinatura recorrente tiver uso baixo."
      />
    </>
  )
}
