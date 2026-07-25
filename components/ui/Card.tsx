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
    <div className="text-[11px] font-semibold tracking-[0.09em] text-ink-faint uppercase">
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
