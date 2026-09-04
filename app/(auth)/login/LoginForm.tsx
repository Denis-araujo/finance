'use client'

import { useState, useTransition } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

/**
 * Só e-mail e senha. A aba "Criar conta" e os botões de Google e Apple
 * saíram em 2026-09-04 (ver o spec da Fundação): a conta nasce por
 * `npm run db:create-user`. O provider Google continua configurado em
 * `lib/auth/index.ts` e a Server Action `cadastrar` continua em
 * `app/(auth)/actions.ts` — o que saiu foi a porta de entrada, não o
 * suporte.
 */
export function LoginForm() {
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, startTransition] = useTransition()
  const router = useRouter()

  async function onSubmit(formData: FormData) {
    setErro(null)

    // O try/catch existe porque `signIn` pode lançar (rede caindo, 500 do
    // endpoint de auth). Sem ele a rejeição some silenciosamente e o
    // usuário fica olhando o formulário sem navegação e sem mensagem — sem
    // nenhuma pista do que aconteceu.
    try {
      const login = await signIn('credentials', {
        email: formData.get('email'),
        password: formData.get('password'),
        redirect: false,
      })

      if (login?.error) {
        setErro('E-mail ou senha incorretos.')
        return
      }

      router.push('/dashboard')
    } catch {
      setErro('Não foi possível concluir agora. Tente novamente.')
    }
  }

  return (
    <div className="rounded-hero border border-line bg-surface px-8 py-9 shadow-hero">
      <div className="mb-6 text-center">
        <div className="text-[19px] font-bold tracking-[-0.015em] text-ink-strong">
          Bem-vindo de volta
        </div>
        <div className="mt-1.5 text-[13px] text-ink-soft">
          Continue de onde parou
        </div>
      </div>

      {/*
        A callback é async e aguardada: com `void onSubmit(fd)` a transição
        encerrava na hora, `pendente` voltava a false com a requisição ainda
        em voo, e o botão reabilitava — dando para enviar duas vezes.
      */}
      <form action={(fd) => startTransition(async () => { await onSubmit(fd) })}>
        <div className="flex flex-col gap-2.5">
          <Input
            type="email"
            name="email"
            label="E-mail"
            placeholder="seu@email.com"
            autoComplete="email"
            required
          />
          <Input
            type="password"
            name="password"
            label="Senha"
            placeholder="Senha"
            autoComplete="current-password"
            required
          />
        </div>

        {erro && (
          <div role="alert" className="mt-3 text-center text-[12.5px] text-danger">
            {erro}
          </div>
        )}

        <Button type="submit" fullWidth disabled={pendente} className="mt-4.5">
          {pendente ? 'Aguarde…' : 'Entrar'}
        </Button>
      </form>

      <p className="mt-4 text-center text-[11.5px] leading-relaxed text-ink-faint">
        Ao continuar, você concorda com nossos <a href="#">Termos</a> e{' '}
        <a href="#">Privacidade</a>.
      </p>
    </div>
  )
}
