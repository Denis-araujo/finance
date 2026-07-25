'use client'

import { forwardRef, useId } from 'react'
import { cn } from '@/lib/utils/cn'

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  function Input({ label, error, id, className, ...props }, ref) {
    const generatedId = useId()
    const inputId = id ?? generatedId
    const errorId = `${inputId}-erro`

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-medium text-ink-soft">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            'w-full rounded-control border border-field-line bg-field',
            'px-3.5 py-3 text-[13.5px] text-ink outline-none',
            'transition-colors placeholder:text-ink-faint',
            'focus:border-accent focus:outline-2 focus:outline-offset-1 focus:outline-accent-soft',
            error && 'border-danger',
            className,
          )}
          {...props}
        />
        {error && (
          <span id={errorId} role="alert" className="text-[11.5px] text-danger">
            {error}
          </span>
        )}
      </div>
    )
  },
)
