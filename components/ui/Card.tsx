import { cn } from '@/lib/utils/cn'

export function Card({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'rounded-card border border-line bg-surface p-5 shadow-card',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function CardEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.75 text-[11px] font-semibold tracking-[0.09em] text-ink-faint uppercase">
      <span className="size-1.25 shrink-0 rounded-full bg-accent" />
      {children}
    </div>
  )
}

export function CardTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[14.5px] font-semibold tracking-[-0.005em] text-ink">
      {children}
    </div>
  )
}
