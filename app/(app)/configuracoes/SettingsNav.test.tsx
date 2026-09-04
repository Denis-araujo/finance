import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const pathname = vi.hoisted(() => ({ atual: '/configuracoes/perfil' }))
vi.mock('next/navigation', () => ({ usePathname: () => pathname.atual }))

import { SettingsNav } from './SettingsNav'

describe('SettingsNav', () => {
  it('lista as oito seções na ordem do design', () => {
    render(<SettingsNav />)

    const itens = screen.getAllByRole('link').map((link) => link.textContent)
    expect(itens).toEqual([
      'Perfil',
      'Contas e Integrações',
      'Preferências do Copiloto',
      'Notificações',
      'Importações',
      'Aparência',
      'Segurança',
      'Privacidade e Dados',
    ])
  })

  it('marca a seção atual com aria-current', () => {
    pathname.atual = '/configuracoes/seguranca'
    render(<SettingsNav />)

    expect(screen.getByRole('link', { name: 'Segurança' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: 'Perfil' })).not.toHaveAttribute(
      'aria-current',
    )
  })
})
