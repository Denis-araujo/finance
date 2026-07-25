import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Junta classes condicionais e resolve conflitos do Tailwind — a última
 * classe do mesmo grupo vence, o que faz `className` de fora sobrescrever
 * o padrão do componente.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
