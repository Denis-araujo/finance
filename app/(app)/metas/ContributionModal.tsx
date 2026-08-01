'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { parseMoney, type Currency } from '@/lib/finance/money'
import type { GoalRow } from '@/lib/db/goals'
import { addGoalContribution } from './actions'

/** `today` chega do servidor para o padrão do campo não depender do relógio do cliente. */
function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function ContributionModal({
  open,
  onClose,
  goal,
  currency,
  today,
}: {
  open: boolean
  onClose: () => void
  goal: GoalRow | null
  currency: Currency
  today: Date
}) {
  const router = useRouter()
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(isoDay(today))
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!open || goal === null) return null

  // Ligação a uma const nova para o TypeScript carregar o estreitamento de
  // `goal` (não-nulo) dentro do closure de onSubmit, sem precisar de `goal!`.
  const g = goal

  // Sem `key` na Task 13, a instância deste modal persiste entre aberturas —
  // sem isso, reabrir para outra meta reaproveitaria valor e data do aporte
  // anterior, arriscando registrar o aporte na meta errada.
  function reset() {
    setAmount('')
    setDate(isoDay(today))
    setError(null)
  }

  function close() {
    reset()
    onClose()
  }

  async function onSubmit() {
    setError(null)

    const parsed = parseMoney(amount, currency)
    if (parsed === null || parsed <= 0) {
      setError('Informe um valor maior que zero.')
      return
    }

    setSubmitting(true)
    try {
      const result = await addGoalContribution({
        goalId: g.id,
        amount,
        date,
        currency,
      })

      if (!result.ok) {
        setError(result.error)
        return
      }

      router.refresh()
      close()
    } catch {
      setError('Não foi possível registrar agora. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 p-5"
      onClick={close}
    >
      <div
        role="dialog"
        aria-label="Registrar aporte"
        className="flex w-full max-w-120 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="text-base font-semibold text-ink-strong">Registrar aporte</div>
        <div className="text-[13px] text-ink-soft">Meta: {goal.name}</div>

        <Input
          label="Valor"
          placeholder="0,00"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        <Input
          label="Data"
          type="date"
          max={isoDay(today)}
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />

        {error && (
          <div role="alert" className="text-[12.5px] text-danger">
            {error}
          </div>
        )}

        <div className="mt-1 flex justify-end gap-2">
          <Button variant="secondary" onClick={close}>
            Cancelar
          </Button>
          <Button onClick={onSubmit} disabled={submitting}>
            {submitting ? 'Registrando…' : 'Registrar'}
          </Button>
        </div>
      </div>
    </div>
  )
}
