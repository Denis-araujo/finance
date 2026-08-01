import { notFound } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getImportComLinhas } from '@/lib/db/imports'
import { listCategories } from '@/lib/db/categories'
import { getProfile } from '@/lib/db/profile'
import { requireProfile } from '../../requireProfile'
import { RevisaoImportacao } from './RevisaoImportacao'

export default async function RevisaoImportacaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { id } = await params
  const query = await searchParams
  const userId = (await auth())!.user!.id!

  const [importacao, categorias, perfilRow] = await Promise.all([
    getImportComLinhas(id, userId),
    listCategories(userId),
    getProfile(userId),
  ])

  const perfil = await requireProfile(userId, perfilRow)

  // `getImportComLinhas` já filtra por userId, então "não encontrado" cobre
  // tanto id inexistente quanto import de outro usuário — sem revelar qual.
  if (!importacao) notFound()

  // Duplicadas/malformadas chegam via query string (ver UploadForm): o
  // upload é um POST síncrono e este GET é a navegação seguinte, então a
  // URL é o único jeito de carregar esse resumo para o Server Component.
  const duplicadas = Number(primeiroValor(query.duplicadas)) || 0
  const malformadas = Number(primeiroValor(query.malformadas)) || 0

  return (
    <RevisaoImportacao
      importacao={importacao}
      categorias={categorias}
      moedaBase={perfil.moedaBase}
      duplicadas={duplicadas}
      malformadas={malformadas}
    />
  )
}

function primeiroValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor
}
