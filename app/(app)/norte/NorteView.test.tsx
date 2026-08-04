import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ThemeProvider } from '@/components/ui/ThemeProvider'
import { NorteView } from './NorteView'
import type { Insight } from '@/lib/copilot/types'

// CabecalhoPagina importa a Server Action `sair`, que arrasta next-auth para
// a árvore de import do teste — mesmo mock usado em ReportsView.test.tsx e
// TransacoesView.test.tsx para o mesmo componente.
vi.mock('@/app/(app)/actions', () => ({ sair: vi.fn() }))

function insight(overrides: Partial<Insight> = {}): Insight {
  return {
    id: overrides.id ?? 'budget-estourado',
    surfaces: overrides.surfaces ?? ['dashboard', 'metas', 'norte'],
    tone: overrides.tone ?? 'atencao',
    text: overrides.text ?? 'Transporte passou do limite em R$ 150,00.',
  }
}

const PROPS = {
  nomeUsuario: 'Rafael',
  email: 'rafael@exemplo.com',
}

// CabecalhoPagina usa useTheme, que exige o ThemeProvider por cima.
function renderView(insights: Insight[]) {
  return render(
    <ThemeProvider>
      <NorteView {...PROPS} insights={insights} />
    </ThemeProvider>,
  )
}

describe('NorteView', () => {
  it('lista todos os insights', () => {
    renderView([
      insight({ id: 'a', text: 'Primeiro.' }),
      insight({ id: 'b', text: 'Segundo.' }),
      insight({ id: 'c', text: 'Terceiro.' }),
    ])

    expect(screen.getByText('Primeiro.')).toBeInTheDocument()
    expect(screen.getByText('Segundo.')).toBeInTheDocument()
    expect(screen.getByText('Terceiro.')).toBeInTheDocument()
  })

  it('mostra estado vazio numa conta sem dados', () => {
    renderView([])

    expect(screen.getByText(/ainda não tem dados suficientes/i)).toBeInTheDocument()
  })

  // Projeção, simulador e planos são os Sub-projetos 7, 8 e 9. O layout
  // fica fiel desde já, desabilitado — mesmo padrão do BudgetCard no
  // Sub-projeto 3 e dos três painéis Echo.
  it('mostra os blocos futuros como em breve', () => {
    renderView([insight()])

    expect(screen.getAllByText('em breve').length).toBeGreaterThanOrEqual(3)
    expect(screen.getByText('Projeção de saldo')).toBeInTheDocument()
    expect(screen.getByText('Simulador de cenários')).toBeInTheDocument()
    expect(screen.getByText('Planos de ação')).toBeInTheDocument()
  })
})
