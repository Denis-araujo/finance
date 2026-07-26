'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { useTheme } from '@/components/ui/ThemeProvider'
import { sair } from '@/app/(app)/actions'

interface CabecalhoPaginaProps {
  titulo: string
  subtitulo: string
  nomeUsuario: string
  email: string
  acoes?: React.ReactNode
}

const ITEM_MENU =
  'flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-[13px] transition-colors cursor-pointer'
const ITEM_MENU_DESABILITADO = 'cursor-not-allowed text-ink-faint opacity-60'
const ITEM_MENU_ATIVO = 'text-ink hover:bg-tab-idle'

/**
 * Cabeçalho repetido em todas as telas do shell autenticado, replicando o
 * cluster tema/menu-de-usuário do design (claude.ai/design, "Dashboard v2").
 * "Meu perfil" e "Ajuda e suporte" não têm destino ainda — mesmo padrão já
 * usado no login com Apple e no "+ Conectar conta": desabilitado com
 * tooltip "Em breve", em vez de link morto ou item omitido.
 */
export function CabecalhoPagina({
  titulo,
  subtitulo,
  nomeUsuario,
  email,
  acoes,
}: CabecalhoPaginaProps) {
  const [menuAberto, setMenuAberto] = useState(false)
  const { theme, toggleTheme } = useTheme()
  const inicial = nomeUsuario.trim().charAt(0).toUpperCase() || '?'

  return (
    <header className="flex items-center justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink-strong">{titulo}</h1>
        <p className="mt-0.5 text-sm text-ink-soft">{subtitulo}</p>
      </div>

      <div className="flex items-center gap-2.5">
        <ThemeToggle />
        {acoes}

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuAberto((aberto) => !aberto)}
            aria-label="Menu do usuário"
            className="flex size-9.5 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-transparent bg-accent-soft text-[13.5px] font-bold text-accent transition-colors hover:border-line"
          >
            {inicial}
          </button>

          {menuAberto && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuAberto(false)} />
              <div className="absolute top-11 right-0 z-20 w-58 rounded-card border border-line bg-surface p-2 shadow-card">
                <div className="mb-1.5 flex items-center gap-2.5 border-b border-line px-2.5 pb-3">
                  <div className="flex size-8.5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent">
                    {inicial}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-ink">{nomeUsuario}</div>
                    <div className="truncate text-[11.5px] text-ink-soft">{email}</div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled
                  title="Em breve"
                  className={`${ITEM_MENU} ${ITEM_MENU_DESABILITADO}`}
                >
                  Meu perfil
                </button>

                <Link
                  href="/configuracoes"
                  onClick={() => setMenuAberto(false)}
                  className={`${ITEM_MENU} ${ITEM_MENU_ATIVO}`}
                >
                  Configurações
                </Link>

                <button
                  type="button"
                  onClick={toggleTheme}
                  className={`${ITEM_MENU} ${ITEM_MENU_ATIVO} justify-between`}
                >
                  <span>Alternar tema</span>
                  <span className="text-[11.5px] text-ink-soft">
                    {theme === 'dark' ? 'Escuro' : 'Claro'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled
                  title="Em breve"
                  className={`${ITEM_MENU} ${ITEM_MENU_DESABILITADO}`}
                >
                  Ajuda e suporte
                </button>

                <div className="my-1.5 h-px bg-line" />

                <form action={sair}>
                  <button
                    type="submit"
                    className={`${ITEM_MENU} text-danger hover:bg-tab-idle`}
                  >
                    Sair da conta
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
