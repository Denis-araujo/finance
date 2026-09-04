'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { excluirConta } from './actions'

/**
 * Confirmação por digitação do e-mail. O botão desabilitado é conveniência —
 * a verificação que protege é a do servidor, que compara com o e-mail da
 * sessão.
 */
export function ExcluirContaModal({ email }: { email: string }) {
  const [aberto, setAberto] = useState(false)
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const confere = confirmacao.trim().toLowerCase() === email.toLowerCase()

  function fechar() {
    setConfirmacao('')
    setErro(null)
    setEnviando(false)
    setAberto(false)
  }

  async function onConfirmar() {
    setErro(null)
    setEnviando(true)
    try {
      // Em caso de sucesso a ação desloga e redireciona, então não há nada a
      // fazer aqui depois — só o caminho de erro volta.
      const resultado = await excluirConta(confirmacao)
      if (!resultado.ok) setErro(resultado.error)
    } catch {
      setErro('Não foi possível excluir a conta agora. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        className="border-danger px-4 py-2.5 text-[12.5px] text-danger"
        onClick={() => setAberto(true)}
      >
        Excluir conta
      </Button>

      {aberto && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-5">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Excluir conta"
            className="flex w-full max-w-100 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-card"
          >
            <div className="text-base font-bold text-ink-strong">Excluir conta</div>
            <p className="text-[13px] leading-relaxed text-ink-soft">
              Isto apaga permanentemente seu perfil, contas, cartões,
              transações, metas, orçamentos e importações. Não dá para
              desfazer. Se quiser guardar uma cópia, exporte seus dados antes.
            </p>

            <Input
              label="Digite seu e-mail para confirmar"
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.target.value)}
              placeholder={email}
            />

            {erro && (
              <p role="alert" className="text-[12.5px] text-danger">
                {erro}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                className="px-4 py-2.5 text-[13px]"
                disabled={enviando}
                onClick={fechar}
              >
                Cancelar
              </Button>
              <Button
                className="bg-danger px-4 py-2.5 text-[13px] shadow-none hover:not-disabled:bg-danger"
                disabled={!confere || enviando}
                onClick={onConfirmar}
              >
                Excluir minha conta
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
