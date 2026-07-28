import { Card } from '@/components/ui/Card'

const BUTTON =
  'block rounded-control border border-line px-4 py-2.5 text-center text-[12.5px] font-semibold transition-colors'

/**
 * O CSV é um link, não um botão com fetch: o navegador cuida do download a
 * partir do Content-Disposition do Route Handler, sem precisar de estado de
 * carregamento nem de Blob no cliente.
 */
export function ExportCard() {
  return (
    <Card>
      <div className="mb-2.5 text-[12px] text-ink-soft">Exporte os dados deste período</div>

      <div className="flex flex-col gap-2.5">
        <a href="/api/relatorios/export" className={`${BUTTON} text-ink hover:bg-tab-idle`}>
          Exportar CSV
        </a>

        <button
          type="button"
          disabled
          className={`${BUTTON} cursor-not-allowed text-ink-faint opacity-60`}
        >
          Exportar PDF <span className="font-normal">(em breve)</span>
        </button>
      </div>
    </Card>
  )
}
