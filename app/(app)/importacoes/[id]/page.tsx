import { notFound } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getImportComLinhas } from '@/lib/db/imports'
import { listCategories } from '@/lib/db/categories'
import { getProfile } from '@/lib/db/profile'
import { RevisaoImportacao } from './RevisaoImportacao'

export default async function RevisaoImportacaoPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const userId = (await auth())!.user!.id!

  const [importacao, categorias, perfil] = await Promise.all([
    getImportComLinhas(id, userId),
    listCategories(userId),
    getProfile(userId),
  ])

  // `getImportComLinhas` já filtra por userId, então "não encontrado" cobre
  // tanto id inexistente quanto import de outro usuário — sem revelar qual.
  if (!importacao) notFound()

  return (
    <RevisaoImportacao
      importacao={importacao}
      categorias={categorias}
      moedaBase={perfil!.moedaBase}
    />
  )
}
