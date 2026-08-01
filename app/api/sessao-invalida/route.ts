import { signOut } from '@/lib/auth'

/**
 * Descarta um cookie de sessão que aponta para um usuário que não existe
 * mais e devolve a pessoa ao login.
 *
 * Existe como Route Handler, e não como um `redirect('/login')` direto no
 * layout, por dois motivos: não se pode escrever cookie durante a
 * renderização de um Server Component, e o middleware manda todo mundo com
 * JWT válido de `/login` para `/dashboard` — sem limpar o cookie antes, o
 * redirect entraria em pingue-pongue.
 */
export async function GET() {
  await signOut({ redirectTo: '/login' })
}
