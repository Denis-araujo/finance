'use client'

import { useState, useTransition } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { cn } from '@/lib/utils/cn'
import { cadastrar } from '../actions'

type Aba = 'login' | 'signup'

export function LoginForm() {
  const [aba, setAba] = useState<Aba>('login')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, startTransition] = useTransition()
  const router = useRouter()

  const isSignup = aba === 'signup'

  function trocarAba(nova: Aba) {
    setAba(nova)
    setErro(null)
  }

  async function onSubmit(formData: FormData) {
    setErro(null)

    // O try/catch existe porque `cadastrar` e `signIn` podem lançar (erro do
    // banco, rede caindo, 500 do endpoint de auth). Sem ele a rejeição some
    // silenciosamente e o usuário fica olhando o formulário sem navegação e
    // sem mensagem — sem nenhuma pista do que aconteceu.
    try {
      if (isSignup) {
        const resultado = await cadastrar(formData)
        if (!resultado.ok) {
          setErro(resultado.error)
          return
        }
      }

      const login = await signIn('credentials', {
        email: formData.get('email'),
        password: formData.get('password'),
        redirect: false,
      })

      if (login?.error) {
        setErro('E-mail ou senha incorretos.')
        return
      }

      router.push(isSignup ? '/boas-vindas' : '/dashboard')
    } catch {
      setErro('Não foi possível concluir agora. Tente novamente.')
    }
  }

  const classeAba = (ativa: boolean) =>
    cn(
      'flex-1 cursor-pointer rounded-lg py-[9px] text-center text-[13px] font-semibold transition-all',
      ativa ? 'bg-surface text-ink shadow-sm' : 'text-tab-idle-ink',
    )

  return (
    <div className="rounded-hero border border-line bg-surface px-8 py-9 shadow-hero">
      <div role="tablist" className="mb-6 flex rounded-[11px] bg-tab-idle p-1">
        <button
          type="button"
          role="tab"
          aria-selected={!isSignup}
          className={classeAba(!isSignup)}
          onClick={() => trocarAba('login')}
        >
          Entrar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isSignup}
          className={classeAba(isSignup)}
          onClick={() => trocarAba('signup')}
        >
          Criar conta
        </button>
      </div>

      <div className="mb-6 text-center">
        <div className="text-[19px] font-bold tracking-[-0.015em] text-ink-strong">
          {isSignup ? 'Criar sua conta' : 'Bem-vindo de volta'}
        </div>
        <div className="mt-1.5 text-[13px] text-ink-soft">
          {isSignup ? 'Leva menos de 1 minuto' : 'Continue de onde parou'}
        </div>
      </div>

      <div className="mb-5 flex flex-col gap-2.5">
        <Button
          variant="secondary"
          className="py-[11px] text-[13.5px]"
          onClick={() => signIn('google', { callbackUrl: '/dashboard' })}
        >
          Continuar com Google
        </Button>
        <Button
          variant="secondary"
          className="py-[11px] text-[13.5px]"
          disabled
          title="Em breve"
        >
          Continuar com Apple
        </Button>
      </div>

      <div className="mb-5 flex items-center gap-2.5">
        <span className="h-px flex-1 bg-line" />
        <span className="text-[11.5px] text-ink-faint">ou com e-mail</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      {/*
        A callback é async e aguardada: com `void onSubmit(fd)` a transição
        encerrava na hora, `pendente` voltava a false com a requisição ainda
        em voo, e o botão reabilitava — dando para enviar duas vezes e
        derrubar o segundo envio no e-mail duplicado.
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
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            required
          />
        </div>

        {erro && (
          <div role="alert" className="mt-3 text-center text-[12.5px] text-danger">
            {erro}
          </div>
        )}

        <Button type="submit" fullWidth disabled={pendente} className="mt-4.5">
          {pendente ? 'Aguarde…' : isSignup ? 'Criar conta grátis' : 'Entrar'}
        </Button>
      </form>

      <p className="mt-4 text-center text-[11.5px] leading-relaxed text-ink-faint">
        Ao continuar, você concorda com nossos <a href="#">Termos</a> e{' '}
        <a href="#">Privacidade</a>.
      </p>
    </div>
  )
}
