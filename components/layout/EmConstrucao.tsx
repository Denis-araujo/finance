export function EmConstrucao({ titulo }: { titulo: string }) {
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">
        {titulo}
      </h1>
      <div className="mt-15 flex flex-col items-center gap-2 text-center">
        <div className="text-[15px] font-semibold text-ink">
          Esta área está em construção
        </div>
        <div className="text-[13px] text-ink-soft">
          Em breve você poderá gerenciar isso por aqui.
        </div>
      </div>
    </div>
  )
}
