import { redirect } from 'next/navigation'

/** A tela não tem conteúdo próprio: a primeira seção é o Perfil. */
export default function ConfiguracoesPage() {
  redirect('/configuracoes/perfil')
}
