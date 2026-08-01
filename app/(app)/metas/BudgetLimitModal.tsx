'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { parseMoney, type Currency } from '@/lib/finance/money'
import type { Category } from '@/lib/db/categories'
import { saveBudgetLimit } from './actions'

export function BudgetLimitModal({
  open,
  onClose,
  categories,
  initialCategoryId,
  currency,
}: {
  open: boolean
  onClose: () => void
  categories: Category[]
  initialCategoryId: string | null
  currency: Currency
}) {
  const router = useRouter()
  const [categoryId, setCategoryId] = useState(initialCategoryId ?? categories[0]?.id ?? '')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!open) return null

  // A `key` em MetasView.tsx só remonta quando a categoria muda — reabrir
  // para "+ Definir limite" ou para a mesma categoria repete a instância, e
  // sem reset() o formulário reapareceria com o valor e o erro da vez
  // anterior.
  function reset() {
    setCategoryId(initialCategoryId ?? categories[0]?.id ?? '')
    setAmount('')
    setError(null)
  }

  function close() {
    reset()
    onClose()
  }

  async function onSubmit() {
    setError(null)

    // Zero é legítimo aqui: equivale a remover o limite.
    const parsed = parseMoney(amount, currency)
    if (parsed === null || parsed < 0) {
      setError('Informe um valor válido.')
      return
    }

    setSubmitting(true)
    try {
      const result = await saveBudgetLimit({ categoryId, amount, currency })

      if (!result.ok) {
        setError(result.error)
        return
      }

      router.refresh()
      close()
    } catch {
      setError('Não foi possível salvar agora. Tente novamente.')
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
        aria-label="Definir limite"
        className="flex w-full max-w-120 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="text-base font-semibold text-ink-strong">Definir limite</div>

        <label className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-medium text-ink-soft">Categoria</span>
          <select
            aria-label="Categoria"
            className="rounded-control border border-line bg-field px-3 py-2.5 text-[13.5px] text-ink"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.nome}
              </option>
            ))}
          </select>
        </label>

        <Input
          label="Limite mensal"
          placeholder="0,00"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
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
            {submitting ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
      </div>
    </div>
  )
}
