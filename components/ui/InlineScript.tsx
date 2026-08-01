/**
 * Script inline que roda durante o parse do HTML, antes da primeira pintura.
 *
 * O `type` alterna de propósito: no servidor sai `text/javascript`, e o
 * browser executa o script ao parsear a resposta; no cliente sai
 * `text/plain`, inerte. Isso existe porque o React nunca executa um
 * `<script>` que ele mesmo renderiza no cliente — e, em desenvolvimento,
 * avisa no console sempre que uma renderização produz um. Marcá-lo como
 * inerte no cliente diz ao React que não há nada a executar ali, sem mudar
 * nada no servidor, que é onde o script importa.
 *
 * `suppressHydrationWarning` absorve justamente a diferença de `type` entre
 * os dois lados.
 *
 * Ver `node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md`.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
