'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { cn } from '@/lib/utils/cn'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { sair } from '@/app/(app)/actions'

const ITEM =
  'flex items-center gap-2.75 rounded-nav border-l-[3px] border-l-transparent pl-[9px] pr-3 py-[9px] text-sm font-medium text-tab-idle-ink transition-all hover:bg-tab-idle hover:text-ink'
const ITEM_ATIVO =
  'border-l-accent bg-accent-soft font-semibold text-accent hover:bg-accent-soft hover:text-accent'
const GRUPO_TITULO =
  'px-3 pt-3.5 pb-1 text-[10.5px] font-bold tracking-[0.07em] text-ink-faint uppercase'

const ICONE = 'shrink-0'

function IconeDashboard() {
  return (
    <svg className={ICONE} width="18" height="18" viewBox="0 0 18 18" fill="none">
      <rect x="2" y="2" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      <rect x="10" y="2" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      <rect x="2" y="10" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      <rect x="10" y="10" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

function IconeTransacoes() {
  return (
    <svg className={ICONE} width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path d="M3 5H15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M3 9H12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M3 13H9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function IconeCartoes() {
  return (
    <svg className={ICONE} width="18" height="18" viewBox="0 0 18 18" fill="none">
      <rect x="2" y="4" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M2 8H16" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

function IconeContas() {
  return (
    <svg className={ICONE} width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path
        d="M2 7L9 2L16 7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="3" y="7" width="12" height="8" rx="1" stroke="currentColor" strokeWidth="1.6" />
      <path d="M6 10V13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M9 10V13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 10V13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function IconeMetas() {
  return (
    <svg className={ICONE} width="18" height="18" viewBox="0 0 18 18" fill="none">
      <circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="9" cy="9" r="3.5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="9" cy="9" r="0.8" fill="currentColor" />
    </svg>
  )
}

function IconeRelatorios() {
  return (
    <svg className={ICONE} width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path d="M4 14V9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M9 14V4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M14 14V11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function IconeEcho() {
  return (
    <svg className={ICONE} width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path
        d="M9 2L10.5 7.5L16 9L10.5 10.5L9 16L7.5 10.5L2 9L7.5 7.5L9 2Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function IconeImportacoes() {
  return (
    <svg className={ICONE} width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path
        d="M4 11V14.5C4 15.05 4.45 15.5 5 15.5H13C13.55 15.5 14 15.05 14 14.5V11"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9 2.5V10.5M9 2.5L6 5.5M9 2.5L12 5.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function IconeConfiguracoes() {
  return (
    <svg className={ICONE} width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path d="M2 5H14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="11" cy="5" r="1.8" fill="currentColor" />
      <path d="M4 9H16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="7" cy="9" r="1.8" fill="currentColor" />
      <path d="M2 13H14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="13" r="1.8" fill="currentColor" />
    </svg>
  )
}

function ItemNav({
  href,
  label,
  Icone,
  ativo,
}: {
  href: string
  label: string
  Icone: () => React.JSX.Element
  ativo: boolean
}) {
  return (
    <Link
      href={href}
      aria-current={ativo ? 'page' : undefined}
      className={cn(ITEM, ativo && ITEM_ATIVO)}
    >
      <Icone />
      <span>{label}</span>
    </Link>
  )
}

const DASHBOARD = { href: '/dashboard', label: 'Dashboard', Icone: IconeDashboard }

const GRUPOS = [
  {
    titulo: 'Financeiro',
    itens: [
      { href: '/transacoes', label: 'Transações', Icone: IconeTransacoes },
      { href: '/cartoes', label: 'Cartões', Icone: IconeCartoes },
      { href: '/contas', label: 'Contas', Icone: IconeContas },
    ],
  },
  {
    titulo: 'Planejamento',
    itens: [
      { href: '/metas', label: 'Metas', Icone: IconeMetas },
      { href: '/relatorios', label: 'Relatórios', Icone: IconeRelatorios },
      { href: '/norte', label: 'Echo', Icone: IconeEcho },
    ],
  },
  {
    titulo: 'Dados',
    itens: [{ href: '/importacoes', label: 'Importações', Icone: IconeImportacoes }],
  },
]

export function Sidebar({
  nomeUsuario,
  subtitulo,
}: {
  nomeUsuario: string
  subtitulo: string
}) {
  const pathname = usePathname()
  const [menuAberto, setMenuAberto] = useState(false)

  const inicial = nomeUsuario.trim().charAt(0).toUpperCase() || '?'

  return (
    <aside className="flex h-screen w-62 min-w-62 flex-col justify-between overflow-y-auto border-r border-line-side bg-surface-side px-3.5 py-5 transition-colors">
      <div className="flex flex-col gap-6.5">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <div className="gradiente-marca flex size-[30px] shrink-0 items-center justify-center rounded-nav">
            <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
              <path
                d="M9 2L10.5 7.5L16 9L10.5 10.5L9 16L7.5 10.5L2 9L7.5 7.5L9 2Z"
                fill="white"
              />
            </svg>
          </div>
          <div className="text-[15px] font-bold tracking-[-0.01em] text-ink-strong">
            Echo
          </div>
        </div>

        <nav className="flex flex-col gap-0.5">
          <ItemNav {...DASHBOARD} ativo={pathname === DASHBOARD.href} />

          {GRUPOS.map((grupo) => (
            <div key={grupo.titulo} className="flex flex-col gap-0.5">
              <div className={GRUPO_TITULO}>{grupo.titulo}</div>
              {grupo.itens.map((item) => (
                <ItemNav key={item.href} {...item} ativo={pathname === item.href} />
              ))}
            </div>
          ))}
        </nav>
      </div>

      <div className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-xs font-medium text-ink-soft">Tema</span>
          <ThemeToggle />
        </div>

        <ItemNav
          href="/configuracoes"
          label="Configurações"
          Icone={IconeConfiguracoes}
          ativo={pathname === '/configuracoes'}
        />

        <div className="relative mt-2.5 border-t border-line-side pt-4">
          <button
            type="button"
            onClick={() => setMenuAberto((aberto) => !aberto)}
            aria-label="Menu de perfil"
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-nav p-2 text-left transition-colors hover:bg-tab-idle"
          >
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent">
              {inicial}
            </div>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold text-ink">{nomeUsuario}</div>
              <div className="truncate text-xs text-ink-soft">{subtitulo}</div>
            </div>
          </button>

          {menuAberto && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuAberto(false)} />
              <div className="absolute bottom-full left-0 z-20 mb-1 w-full rounded-card border border-line bg-surface p-1.5 shadow-card">
                <form action={sair}>
                  <button
                    type="submit"
                    className="w-full cursor-pointer rounded-control px-3 py-2 text-left text-[13px] text-danger transition-colors hover:bg-tab-idle"
                  >
                    Sair da conta
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  )
}
