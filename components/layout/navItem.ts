/**
 * Classes do item de navegação, compartilhadas pela `Sidebar` e pela navegação
 * de seções das Configurações.
 *
 * Moram num módulo só porque as duas precisam ser idênticas: a barra de acento
 * de 3px na esquerda é o que sinaliza "você está aqui" no produto inteiro, e
 * duas cópias da mesma string é como elas divergem sem ninguém notar.
 *
 * O espaçamento de ícone não entra aqui — só a `Sidebar` tem ícones, e ela
 * acrescenta o `gap` por cima.
 */
export const NAV_ITEM =
  'flex items-center rounded-nav border-l-[3px] border-l-transparent pl-[9px] pr-3 py-[9px] text-sm font-medium text-tab-idle-ink transition-all hover:bg-tab-idle hover:text-ink'

export const NAV_ITEM_ATIVO =
  'border-l-accent bg-accent-soft font-semibold text-accent hover:bg-accent-soft hover:text-accent'
