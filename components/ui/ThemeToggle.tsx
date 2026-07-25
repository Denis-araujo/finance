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
      className="flex h-8 w-16 cursor-pointer items-center rounded-full border border-line bg-tab-idle p-[3px] transition-colors"
    >
      <span
        className={cn(
          'size-6 rounded-full bg-surface shadow-card transition-transform',
          isDark && 'translate-x-8',
        )}
      />
    </button>
  )
}
