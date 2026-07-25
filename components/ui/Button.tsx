'use client'

import { cn } from '@/lib/utils/cn'

type Variant = 'primary' | 'secondary' | 'ghost'

const VARIANTES: Record<Variant, string> = {
  primary:
    'bg-accent text-white shadow-accent hover:not-disabled:bg-accent-hover',
  secondary:
    'bg-surface text-ink border-field-line hover:not-disabled:border-accent',
  ghost: 'text-accent hover:not-disabled:bg-accent-soft',
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  fullWidth?: boolean
}

export function Button({
  variant = 'primary',
  fullWidth = false,
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-2',
        'rounded-control border border-transparent px-6 py-3',
        'text-sm font-semibold transition-all',
        'disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTES[variant],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    />
  )
}
