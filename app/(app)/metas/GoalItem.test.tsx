import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { GoalItem } from './GoalItem'
import type { GoalRow } from '@/lib/db/goals'
import type { GoalProgress } from '@/lib/finance/goals'

function goal(overrides: Partial<GoalRow> = {}): GoalRow {
  return {
    id: overrides.id ?? 'goal-1',
    name: overrides.name ?? 'Reserva de emergência',
    icon: overrides.icon ?? null,
    targetAmount: overrides.targetAmount ?? 600_000,
    currentAmount: overrides.currentAmount ?? 450_000,
    deadline: overrides.deadline !== undefined ? overrides.deadline : new Date('2026-12-01T00:00:00Z'),
    completed: overrides.completed ?? false,
    createdAt: overrides.createdAt ?? new Date('2026-01-01T00:00:00Z'),
  }
}

function progress(overrides: Partial<GoalProgress> = {}): GoalProgress {
  return {
    goalId: overrides.goalId ?? 'goal-1',
    pct: overrides.pct ?? 75,
    remaining: overrides.remaining ?? 150_000,
    monthlyPace: overrides.monthlyPace ?? 50_000,
    forecast: overrides.forecast !== undefined ? overrides.forecast : new Date('2026-11-01T00:00:00Z'),
    status: overrides.status ?? 'adiantada',
  }
}

const noop = () => {}

describe('GoalItem', () => {
  it('mostra acumulado, objetivo e progresso', () => {
    render(
      <GoalItem
        goal={goal()}
        progress={progress()}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByText('Reserva de emergência')).toBeInTheDocument()
    expect(screen.getByText('R$ 4.500,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 6.000,00')).toBeInTheDocument()
    expect(screen.getByText(/75% concluído/)).toBeInTheDocument()
    expect(screen.getByText(/faltam R\$ 1\.500,00/)).toBeInTheDocument()
  })

  it('mostra previsão e prazo formatados por mês', () => {
    render(
      <GoalItem
        goal={goal()}
        progress={progress()}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByText(/Previsão: nov\/2026/)).toBeInTheDocument()
    expect(screen.getByText(/Prazo: dez\/2026/)).toBeInTheDocument()
  })

  it('mostra travessão quando não há previsão', () => {
    render(
      <GoalItem
        goal={goal()}
        progress={progress({ forecast: null, monthlyPace: 0, status: 'semRitmo' })}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByText('Previsão: —')).toBeInTheDocument()
  })

  it('mostra "sem prazo" quando a meta não tem prazo', () => {
    render(
      <GoalItem
        goal={goal({ deadline: null })}
        progress={progress({ status: 'emAndamento' })}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByText('Prazo: sem prazo')).toBeInTheDocument()
  })

  it('rotula cada status com o texto do design', () => {
    const rotulos: Array<[GoalProgress['status'], string]> = [
      ['concluida', 'concluída'],
      ['adiantada', 'adiantada'],
      ['noRitmo', 'no ritmo'],
      ['atrasada', 'atrasada'],
      ['semRitmo', 'sem ritmo'],
      ['emAndamento', 'em andamento'],
    ]

    for (const [status, rotulo] of rotulos) {
      const { unmount } = render(
        <GoalItem
          goal={goal()}
          progress={progress({ status })}
          currency="BRL"
          onContribute={noop}
          onComplete={noop}
        />,
      )

      expect(screen.getByText(rotulo)).toBeInTheDocument()
      unmount()
    }
  })

  it('limita a barra a 100%', () => {
    render(
      <GoalItem
        goal={goal({ currentAmount: 900_000 })}
        progress={progress({ pct: 100, remaining: 0, status: 'concluida' })}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.getByTestId('goal-bar')).toHaveStyle({ width: '100%' })
  })

  it('chama onContribute ao clicar em Registrar aporte', async () => {
    const onContribute = vi.fn()
    render(
      <GoalItem
        goal={goal()}
        progress={progress()}
        currency="BRL"
        onContribute={onContribute}
        onComplete={noop}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Registrar aporte' }))

    expect(onContribute).toHaveBeenCalledOnce()
  })

  it('chama onComplete ao clicar em Marcar como concluída', () => {
    const onComplete = vi.fn()
    render(
      <GoalItem
        goal={goal()}
        progress={progress()}
        currency="BRL"
        onContribute={noop}
        onComplete={onComplete}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Marcar como concluída' }))

    expect(onComplete).toHaveBeenCalledOnce()
  })

  it('desabilita o botão de concluir enquanto completing está true', () => {
    render(
      <GoalItem
        goal={goal()}
        progress={progress()}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
        completing
      />,
    )

    expect(screen.getByRole('button', { name: 'Concluindo…' })).toBeDisabled()
  })

  it('esconde as ações da meta concluída', () => {
    render(
      <GoalItem
        goal={goal({ completed: true })}
        progress={progress({ status: 'concluida' })}
        currency="BRL"
        onContribute={noop}
        onComplete={noop}
      />,
    )

    expect(screen.queryByRole('button', { name: 'Registrar aporte' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar como concluída' })).not.toBeInTheDocument()
  })
})
