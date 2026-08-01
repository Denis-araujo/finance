'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { parseMoney, type Currency } from '@/lib/finance/money'
import { addGoal } from './actions'

/**
 * O design não tem botão de criar meta nem desenho de formulário (ver spec,
 * decisão 9) — este modal segue a linguagem visual do NewCardModal.
 */
export function NewGoalModal({
  open,
  onClose,
  currency,
}: {
  open: boolean
  onClose: () => void
  currency: Currency
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [targetAmount, setTargetAmount] = useState('')
  const [deadline, setDeadline] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!open) return null

  // Sem `key` na Task 13, a instância deste modal persiste entre aberturas —
  // sem isso, reabrir mostraria os dados da meta criada (ou descartada) da
  // vez anterior.
  function reset() {
    setName('')
    setTargetAmount('')
    setDeadline('')
    setError(null)
  }

  function close() {
    reset()
    onClose()
  }

  async function onSubmit() {
    setError(null)

    // Mesmas regras do schema no server (`actions.ts`), checadas aqui antes
    // pra dar feedback imediato sem round-trip — a validação obrigatória
    // continua sendo a do server.
    if (name.trim() === '') {
      setError('Informe um nome para a meta.')
      return
    }

    const parsed = parseMoney(targetAmount, currency)
    if (parsed === null || parsed <= 0) {
      setError('Informe um valor maior que zero.')
      return
    }

    setSubmitting(true)
    try {
      const result = await addGoal({ name, targetAmount, deadline, currency })

      if (!result.ok) {
        setError(result.error)
        return
      }

      router.refresh()
      close()
    } catch {
      setError('Não foi possível criar agora. Tente novamente.')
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
        aria-label="Nova meta"
        className="flex w-full max-w-120 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="text-base font-semibold text-ink-strong">Nova meta</div>

        <Input
          label="Nome"
          placeholder="Ex: Reserva de emergência"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Input
          label="Valor-alvo"
          placeholder="0,00"
          value={targetAmount}
          onChange={(event) => setTargetAmount(event.target.value)}
        />
        <Input
          label="Prazo (opcional)"
          type="month"
          value={deadline}
          onChange={(event) => setDeadline(event.target.value)}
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
            {submitting ? 'Criando…' : 'Criar meta'}
          </Button>
        </div>
      </div>
    </div>
  )
}
