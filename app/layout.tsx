import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import { ThemeProvider } from '@/components/ui/ThemeProvider'
import { InlineScript } from '@/components/ui/InlineScript'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

export const metadata: Metadata = {
  title: 'Echo — seu copiloto financeiro',
  description: 'Entenda seu dinheiro, antecipe o que vem e decida melhor.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={inter.variable}>
      <head>
        {/*
          Lê o tema salvo e aplica no <html> antes da primeira pintura,
          ainda antes da hidratação do React — sem isto, quem usa o tema
          escuro vê um flash de tema claro a cada carregamento/navegação
          (o ThemeProvider só corrige o estado depois de montar).
        */}
        <InlineScript
          html={`try { var t = localStorage.getItem('echo-theme'); if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t); } catch (e) {}`}
        />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  )
}
