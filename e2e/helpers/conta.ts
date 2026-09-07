import { expect, type Page } from '@playwright/test'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: 'postgresql://echo:echo_local@localhost:5432/echo_test?schema=public',
  }),
})

export const SENHA_PADRAO = 'senha-de-teste-123'

/**
 * E-mail único por execução — o banco recusa duplicados. O sufixo aleatório
 * importa: só `Date.now()` colide quando dois testes começam no mesmo
 * milissegundo, o que acontece com workers em paralelo.
 */
export function emailUnico(prefixo = 'teste') {
  return `${prefixo}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`
}

/**
 * Cria a conta direto no banco. A tela de login deixou de oferecer cadastro
 * em 2026-09-04, então o E2E não tem mais como criar usuário pela interface.
 *
 * O custo 12 aqui só acompanha o custo usado no resto do projeto — não é
 * exigência de login: o bcrypt lê o custo do próprio hash (`$2a$<custo>$...`),
 * então um custo diferente ainda compara corretamente, só muda o tempo de
 * cálculo.
 */
export async function criarUsuario(email: string, senha = SENHA_PADRAO) {
  return prisma.user.create({
    data: { email, passwordHash: await bcrypt.hash(senha, 12) },
  })
}

export async function entrar(page: Page, email: string, senha = SENHA_PADRAO) {
  await page.goto('/login')
  await page.getByPlaceholder('seu@email.com').fill(email)
  await page.getByPlaceholder('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

/**
 * Percorre o onboarding com renda variável — a configuração que os oito
 * specs de área usavam. Quem precisa de salário fixo faz os passos na mão
 * (`e2e/onboarding.spec.ts`), porque ali o fluxo é o assunto do teste.
 */
export async function concluirOnboarding(page: Page, nome = 'Rafael') {
  await expect(page).toHaveURL('/boas-vindas')
  await page.getByRole('link', { name: 'Vamos te conhecer' }).click()
  await page.getByPlaceholder('Seu nome').fill(nome)
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'R$ BRL' }).click()
  await page.getByRole('button', { name: '🇧🇷 Brasil' }).click()
  await page.getByRole('button', { name: 'Organizar meus gastos' }).click()
  await page.getByRole('button', { name: 'Não, é variável' }).click()
  await page.getByRole('button', { name: 'Prefiro fazer isso depois' }).click()
  await page.getByRole('button', { name: 'Ir para o Dashboard' }).click()
  await expect(page).toHaveURL('/dashboard')
}

/** O que os specs de área realmente querem: conta nova, logada, no Dashboard. */
export async function entrarComContaNova(page: Page, email = emailUnico()) {
  await criarUsuario(email)
  await entrar(page, email)
  await concluirOnboarding(page)
  return email
}
