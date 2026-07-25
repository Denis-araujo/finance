'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { cn } from '@/lib/utils/cn'

const ITEM =
  'flex items-center gap-2.5 rounded-nav px-2.5 py-[9px] text-[13.5px] font-medium text-tab-idle-ink transition-all hover:bg-tab-idle hover:text-ink'
const ITEM_ATIVO =
  'bg-accent-soft font-semibold text-accent hover:bg-accent-soft hover:text-accent'

const GRUPOS = [
  {
    titulo: 'Financeiro',
    itens: [
      { href: '/dashboard', label: 'Dashboard' },
      { href: '/transacoes', label: 'Transações' },
      { href: '/contas', label: 'Contas' },
      { href: '/cartoes', label: 'Cartões' },
    ],
  },
  {
    titulo: 'Planejamento',
    itens: [
      { href: '/metas', label: 'Metas' },
      { href: '/relatorios', label: 'Relatórios' },
    ],
  },
  {
    titulo: 'Dados',
    itens: [
      { href: '/importacoes', label: 'Importações' },
      { href: '/norte', label: 'Norte' },
    ],
  },
]

export function Sidebar() {
  const pathname = usePathname()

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

        {GRUPOS.map((grupo) => (
          <div key={grupo.titulo} className="flex flex-col gap-0.5">
            <div className="mb-1.5 px-2 text-[10px] font-semibold tracking-[0.09em] text-ink-faint uppercase">
              {grupo.titulo}
            </div>
            {grupo.itens.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={pathname === item.href ? 'page' : undefined}
                className={cn(ITEM, pathname === item.href && ITEM_ATIVO)}
              >
                {item.label}
              </Link>
            ))}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between border-t border-line-side p-2 pt-4">
        <Link
          href="/configuracoes"
          aria-current={pathname === '/configuracoes' ? 'page' : undefined}
          className={cn(ITEM, pathname === '/configuracoes' && ITEM_ATIVO)}
        >
          Configurações
        </Link>
        <ThemeToggle />
      </div>
    </aside>
  )
}
