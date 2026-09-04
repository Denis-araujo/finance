'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { alterarSenha } from './actions'

export function SenhaForm() {
  const [senhaAtual, setSenhaAtual] = useState('')
  const [novaSenha, setNovaSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [trocada, setTrocada] = useState(false)
  const [enviando, setEnviando] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setTrocada(false)
    setEnviando(true)
    try {
      const resultado = await alterarSenha({ senhaAtual, novaSenha, confirmacao })
      if (!resultado.ok) {
        setErro(resultado.error)
        return
      }
      setSenhaAtual('')
      setNovaSenha('')
      setConfirmacao('')
      setTrocada(true)
    } catch {
      setErro('Não foi possível alterar a senha agora. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Senha atual"
          type="password"
          autoComplete="current-password"
          value={senhaAtual}
          onChange={(e) => setSenhaAtual(e.target.value)}
          disabled={enviando}
        />
        <div className="hidden sm:block" />
        <Input
          label="Nova senha"
          type="password"
          autoComplete="new-password"
          value={novaSenha}
          onChange={(e) => setNovaSenha(e.target.value)}
          disabled={enviando}
        />
        <Input
          label="Confirmar nova senha"
          type="password"
          autoComplete="new-password"
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          disabled={enviando}
        />
      </div>

      {erro && (
        <p role="alert" className="text-[12.5px] text-danger">
          {erro}
        </p>
      )}
      {trocada && (
        <p aria-live="polite" className="text-[12.5px] text-ink-soft">
          Senha alterada.
        </p>
      )}

      <Button type="submit" className="self-start" disabled={enviando}>
        Alterar senha
      </Button>
    </form>
  )
}
