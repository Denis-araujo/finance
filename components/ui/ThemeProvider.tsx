'use client'

import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'

type Theme = 'light' | 'dark'

const STORAGE_KEY = 'echo-theme'

const listeners = new Set<() => void>()

function getSnapshot(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved === 'dark' ? 'dark' : 'light'
}

// No servidor não existe localStorage — o valor usado para a renderização
// (e para a hidratação) é sempre 'light', igual ao script inline em
// app/layout.tsx que já cobre a primeira pintura no cliente.
function getServerSnapshot(): Theme {
  return 'light'
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

function writeTheme(theme: Theme) {
  localStorage.setItem(STORAGE_KEY, theme)
  document.documentElement.setAttribute('data-theme', theme)
  listeners.forEach((listener) => listener())
}

const ThemeContext = createContext<{
  theme: Theme
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
} | null>(null)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  /**
   * useSyncExternalStore é o mecanismo do próprio React para ler uma fonte
   * externa (localStorage) com segurança em SSR: durante a hidratação usa
   * getServerSnapshot ('light', igual ao servidor) e, logo em seguida,
   * corrige automaticamente para o valor real caso divirja — sem precisar
   * de um setState manual dentro de um efeito (o que dispara o lint
   * react-hooks/set-state-in-effect e causa uma renderização em cascata
   * desnecessária).
   */
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  // Mantém o atributo do <html> sincronizado com o tema — isto é
  // sincronização de sistema externo a partir do estado do React (uso
  // recomendado de efeitos), não um setState, então não é afetado pela
  // regra acima.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  // `writeTheme` já é idempotente: escrever o tema atual reescreve o mesmo
  // valor e notifica os assinantes, que leem o mesmo snapshot.
  const setTheme = (next: Theme) => writeTheme(next)
  const toggleTheme = () => setTheme(theme === 'light' ? 'dark' : 'light')

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme precisa estar dentro de <ThemeProvider>')
  }
  return context
}
