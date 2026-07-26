'use client'

import { useTheme } from './ThemeProvider'
import { cn } from '@/lib/utils/cn'

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  const isDark = theme === 'dark'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
      className="relative flex h-8 w-16 shrink-0 cursor-pointer items-center rounded-full border border-line bg-tab-idle p-[3px] transition-colors"
    >
      <span
        className={cn(
          'absolute size-6.5 rounded-full bg-surface shadow-card transition-transform',
          isDark && 'translate-x-8',
        )}
      />
      <span
        className={cn(
          'relative z-1 flex w-7.25 items-center justify-center transition-opacity',
          isDark ? 'text-ink-faint opacity-45' : 'text-warning opacity-100',
        )}
      >
        <svg width="14" height="14" viewBox="0 0 18 18" fill="none">
          <circle cx="9" cy="9" r="3.5" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M9 1.5V3.5M9 14.5V16.5M16.5 9H14.5M3.5 9H1.5M14.1 3.9L12.7 5.3M5.3 12.7L3.9 14.1M14.1 14.1L12.7 12.7M5.3 5.3L3.9 3.9"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span
        className={cn(
          'relative z-1 flex w-7.25 items-center justify-center transition-opacity',
          isDark ? 'text-ink opacity-100' : 'text-ink-faint opacity-40',
        )}
      >
        <svg width="13" height="13" viewBox="0 0 18 18" fill="none">
          <path
            d="M15.5 10.8A6.8 6.8 0 1 1 7.2 2.5A5.4 5.4 0 0 0 15.5 10.8Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </button>
  )
}
