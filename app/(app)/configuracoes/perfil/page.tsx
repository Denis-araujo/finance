import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from '../../requireProfile'
import { formatMoney } from '@/lib/finance/money'
import { PerfilForm } from './PerfilForm'

export default async function PerfilSettingsPage() {
  const sessao = (await auth())!
  const userId = sessao.user!.id!

  const perfil = await requireProfile(userId, await getProfile(userId))

  return (
    <PerfilForm
      email={sessao.user!.email ?? ''}
      moeda={perfil.moedaBase}
      inicial={{
        nome: perfil.nome,
        pais: perfil.pais,
        objetivo: perfil.objetivo,
        recebeSalarioFixo: perfil.recebeSalarioFixo,
        // `formatMoney` e `parseMoney` fazem a volta completa: o símbolo e
        // os separadores que o primeiro escreve são justamente o que o
        // segundo limpa antes de converter.
        salarioAproximado:
          perfil.salarioAproximado === null
            ? ''
            : formatMoney(perfil.salarioAproximado, perfil.moedaBase),
        diaPagamento: perfil.diaPagamento ?? '',
      }}
    />
  )
}
