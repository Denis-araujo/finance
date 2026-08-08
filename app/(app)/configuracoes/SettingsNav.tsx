'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils/cn'

/** Ordem e rótulos vêm de SETTINGS_SECTIONS no design (Dashboard v2). */
const SECOES = [
  { href: '/configuracoes/perfil', label: 'Perfil' },
  { href: '/configuracoes/contas', label: 'Contas e Integrações' },
  { href: '/configuracoes/copiloto', label: 'Preferências do Copiloto' },
  { href: '/configuracoes/notificacoes', label: 'Notificações' },
  { href: '/configuracoes/importacoes', label: 'Importações' },
  { href: '/configuracoes/aparencia', label: 'Aparência' },
  { href: '/configuracoes/seguranca', label: 'Segurança' },
  { href: '/configuracoes/privacidade', label: 'Privacidade e Dados' },
]

export function SettingsNav() {
  const pathname = usePathname()

  return (
    <nav
      aria-label="Seções de configurações"
      className="flex flex-col gap-0.5 rounded-card border border-line bg-surface p-2.5 shadow-card md:sticky md:top-0"
    >
      {SECOES.map((secao) => {
        const ativo = pathname === secao.href
        return (
          <Link
            key={secao.href}
            href={secao.href}
            aria-current={ativo ? 'page' : undefined}
            className={cn(
              'rounded-control px-3 py-2.5 text-[13.5px] transition-colors',
              ativo
                ? 'bg-accent-soft font-semibold text-accent'
                : 'font-medium text-ink-soft hover:bg-tab-idle',
            )}
          >
            {secao.label}
          </Link>
        )
      })}
    </nav>
  )
}
