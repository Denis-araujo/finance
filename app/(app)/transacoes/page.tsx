import { auth } from '@/lib/auth'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from '../requireProfile'
import { listTransactions } from '@/lib/db/transactions'
import { listCategories } from '@/lib/db/categories'
import { listAccounts } from '@/lib/db/accounts'
import { listCategoryRules } from '@/lib/db/categoryRules'
import { TransacoesView } from './TransacoesView'

export default async function TransacoesPage() {
  const sessao = (await auth())!
  const userId = sessao.user!.id!

  const [transacoes, categorias, contas, perfilRow, regras] = await Promise.all([
    listTransactions(userId),
    listCategories(userId),
    listAccounts(userId),
    getProfile(userId),
    listCategoryRules(userId),
  ])

  const perfil = await requireProfile(userId, perfilRow)

  return (
    <TransacoesView
      transacoesIniciais={transacoes}
      categorias={categorias}
      contas={contas}
      moedaBase={perfil.moedaBase}
      nomeUsuario={perfil.nome}
      email={sessao.user!.email ?? ''}
      regras={regras}
    />
  )
}
