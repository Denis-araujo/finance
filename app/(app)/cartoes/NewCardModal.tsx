'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { parseMoney, type Currency } from '@/lib/finance/money'
import type { ContaComCartoes } from '@/lib/db/accounts'
import { addCreditCard } from './actions'

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

/**
 * O design tem o botão "+ Adicionar cartão" mas não desenha o formulário —
 * este modal segue a linguagem visual dos modais já implementados (Nova
 * transação, Categorias e regras) em vez de inventar padrão novo.
 */
export function NewCardModal({
  open,
  onClose,
  accounts,
  currency,
}: {
  open: boolean
  onClose: () => void
  accounts: ContaComCartoes[]
  currency: Currency
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '')
  const [limit, setLimit] = useState('')
  const [closingDay, setClosingDay] = useState(20)
  const [dueDay, setDueDay] = useState(27)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!open) return null

  async function onSubmit() {
    setError(null)

    // Mesmas regras do schema no server (`actions.ts`), checadas aqui antes
    // pra dar feedback imediato sem depender de round-trip — a validação
    // real e obrigatória continua sendo a do server, não esta.
    if (name.trim() === '') {
      setError('Informe um nome para o cartão.')
      return
    }

    const parsedLimit = parseMoney(limit, currency)
    if (parsedLimit === null || parsedLimit <= 0) {
      setError('Informe um limite maior que zero.')
      return
    }

    setSubmitting(true)
    try {
      const result = await addCreditCard({
        name,
        brand,
        accountId,
        limit,
        closingDay,
        dueDay,
        currency,
      })

      if (!result.ok) {
        setError(result.error)
        return
      }

      router.refresh()
      onClose()
    } catch {
      setError('Não foi possível adicionar agora. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Adicionar cartão"
        className="flex w-full max-w-120 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="text-base font-semibold text-ink-strong">Adicionar cartão</div>

        {accounts.length === 0 ? (
          <>
            <div className="text-[13px] text-ink-soft">
              Você precisa de uma conta bancária antes de cadastrar um cartão. Crie uma conta em{' '}
              <Link href="/contas" className="font-semibold text-accent">
                Contas
              </Link>{' '}
              e volte aqui para vincular o cartão a ela.
            </div>

            <div className="mt-1 flex justify-end">
              <Button variant="secondary" onClick={onClose}>
                Fechar
              </Button>
            </div>
          </>
        ) : (
          <>
            <Input
              label="Nome"
              placeholder="Ex: Cartão Nubank"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Input
              label="Bandeira (opcional)"
              placeholder="Ex: Mastercard"
              value={brand}
              onChange={(event) => setBrand(event.target.value)}
            />

            <label className="flex flex-col gap-1.5">
              <span className="text-[12.5px] font-medium text-ink-soft">Conta vinculada</span>
              <select
                aria-label="Conta vinculada"
                className="rounded-control border border-line bg-field px-3 py-2.5 text-[13.5px] text-ink"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.nome}
                  </option>
                ))}
              </select>
            </label>

            <Input
              label="Limite"
              placeholder="0,00"
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
            />

            <div className="flex gap-3">
              <label className="flex flex-1 flex-col gap-1.5">
                <span className="text-[12.5px] font-medium text-ink-soft">Dia de fechamento</span>
                <select
                  aria-label="Dia de fechamento"
                  className="rounded-control border border-line bg-field px-3 py-2.5 text-[13.5px] text-ink"
                  value={closingDay}
                  onChange={(event) => setClosingDay(Number(event.target.value))}
                >
                  {DAYS.map((day) => (
                    <option key={day} value={day}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-1 flex-col gap-1.5">
                <span className="text-[12.5px] font-medium text-ink-soft">Dia de vencimento</span>
                <select
                  aria-label="Dia de vencimento"
                  className="rounded-control border border-line bg-field px-3 py-2.5 text-[13.5px] text-ink"
                  value={dueDay}
                  onChange={(event) => setDueDay(Number(event.target.value))}
                >
                  {DAYS.map((day) => (
                    <option key={day} value={day}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {error && (
              <div role="alert" className="text-[12.5px] text-danger">
                {error}
              </div>
            )}

            <div className="mt-1 flex justify-end gap-2">
              <Button variant="secondary" onClick={onClose}>
                Cancelar
              </Button>
              <Button onClick={onSubmit} disabled={submitting}>
                {submitting ? 'Adicionando…' : 'Adicionar'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
