import { LoginForm } from './LoginForm'

export default function LoginPage() {
  return (
    <div className="fundo-aurora flex min-h-screen items-center justify-center bg-canvas px-5 py-10">
      <div className="w-full max-w-100 animate-fade-up">
        <div className="mb-9 flex items-center justify-center gap-2.5">
          <div className="gradiente-marca flex size-[34px] shrink-0 items-center justify-center rounded-control">
            <svg width="17" height="17" viewBox="0 0 18 18" fill="none">
              <path
                d="M9 2L10.5 7.5L16 9L10.5 10.5L9 16L7.5 10.5L2 9L7.5 7.5L9 2Z"
                fill="white"
              />
            </svg>
          </div>
          <div className="text-base font-bold tracking-[-0.01em] text-ink-strong">
            copiloto
          </div>
        </div>
        <LoginForm />
      </div>
    </div>
  )
}
