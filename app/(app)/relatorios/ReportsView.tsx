'use client'

import { useState } from 'react'
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina'
import { Card, CardEyebrow, CardTitle } from '@/components/ui/Card'
import { AreaChart } from '@/components/charts/AreaChart'
import { formatMoney, type Currency } from '@/lib/finance/money'
import type { MonthlyPoint, WeeklyPoint, DailyPoint } from '@/lib/finance/series'
import type { CategoryComparison, CategoryEvolutionRow } from '@/lib/finance/categoryStats'
import type { ReportTransaction } from '@/lib/db/reports'
import { PeriodSummary, type PeriodSummaryData } from './PeriodSummary'
import { CategorySpending } from './CategorySpending'
import { CategoryEvolution } from './CategoryEvolution'
import { IncomeVsExpense } from './IncomeVsExpense'
import { TopExpenses } from './TopExpenses'
import { ExportCard } from './ExportCard'

/** Alcances oferecidos pelos chips, em meses. */
const RANGES = [3, 6, 12] as const
const DEFAULT_RANGE = 6

export interface ReportsViewProps {
  nomeUsuario: string
  email: string
  currency: Currency
  monthLabels: string[]
  monthlySeries: MonthlyPoint[]
  weeklySeries: WeeklyPoint[]
  dailySeries: { current: DailyPoint[]; previous: DailyPoint[] }
  categoryComparison: CategoryComparison[]
  categoryEvolution: CategoryEvolutionRow[]
  topExpenses: ReportTransaction[]
  categoryNames: Record<string, string>
  categoryColors: Record<string, string>
  summary: PeriodSummaryData
  monthTitle: string
  daysInMonth: number
}

const CHIP_BASE = 'rounded-full px-3.5 py-1.5 text-[12.5px] cursor-pointer transition-colors'
const CHIP_ACTIVE = 'bg-accent-soft font-semibold text-accent'
const CHIP_INACTIVE = 'bg-field text-ink-soft hover:text-ink'

/**
 * Client Component porque a tela tem estado de interface: os chips de
 * período e o toggle de comparação. Nenhum deles vai ao servidor — o
 * servidor já mandou a série de 12 meses e as duas séries diárias, e aqui
 * só se fatia e se liga a visibilidade.
 */
export function ReportsView(props: ReportsViewProps) {
  const [range, setRange] = useState<number>(DEFAULT_RANGE)
  const [comparing, setComparing] = useState(false)

  const trend = props.monthlySeries.slice(-range)
  const trendLabels = props.monthLabels.slice(-range)

  return (
    <div className="flex flex-col gap-7">
      <CabecalhoPagina
        titulo="Relatórios"
        subtitulo="Explore seus dados financeiros em profundidade"
        nomeUsuario={props.nomeUsuario}
        email={props.email}
      />

      <section className="flex flex-col gap-3">
        <CardEyebrow>Resumo do período</CardEyebrow>
        <PeriodSummary summary={props.summary} currency={props.currency} />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardEyebrow>Comparação temporal</CardEyebrow>
          <div className="flex gap-1">
            {RANGES.map((months) => (
              <button
                key={months}
                type="button"
                aria-pressed={range === months}
                onClick={() => setRange(months)}
                className={`${CHIP_BASE} ${range === months ? CHIP_ACTIVE : CHIP_INACTIVE}`}
              >
                {months} meses
              </button>
            ))}
          </div>
        </div>

        <Card>
          <CardTitle>Total de despesas</CardTitle>
          <div className="mt-3.5">
            <AreaChart
              values={trend.map((point) => point.expenses)}
              formatValue={(value) => formatMoney(value, props.currency)}
              pointLabel={(index) => trendLabels[index] ?? ''}
              axisLabels={{
                left: trendLabels[0] ?? '',
                right: trendLabels[trendLabels.length - 1] ?? '',
              }}
              interactive
            />
          </div>
        </Card>
      </section>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Evolução diária do mês</CardEyebrow>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Gastos dia a dia — {props.monthTitle}</CardTitle>
            <button
              type="button"
              aria-pressed={comparing}
              onClick={() => setComparing((current) => !current)}
              className={`${CHIP_BASE} ${comparing ? CHIP_ACTIVE : CHIP_INACTIVE}`}
            >
              Comparar com mês anterior
            </button>
          </div>

          <div className="mt-3.5">
            <AreaChart
              values={props.dailySeries.current.map((point) => point.cumulative)}
              comparisonValues={
                comparing ? props.dailySeries.previous.map((point) => point.cumulative) : undefined
              }
              formatValue={(value) => formatMoney(value, props.currency)}
              pointLabel={(index) => `Dia ${index + 1}`}
              axisLabels={{ left: 'Dia 1', right: `Dia ${props.daysInMonth}` }}
              interactive
            />
          </div>
        </Card>
      </section>

      <div className="grid grid-cols-1 gap-4.5 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-3">
          <CardEyebrow>Gastos por categoria</CardEyebrow>
          <CategorySpending
            rows={props.categoryComparison}
            categoryNames={props.categoryNames}
            categoryColors={props.categoryColors}
            currency={props.currency}
          />
        </section>

        <section className="flex min-w-0 flex-col gap-3">
          <CardEyebrow>Evolução por categoria</CardEyebrow>
          <CategoryEvolution
            rows={props.categoryEvolution}
            categoryNames={props.categoryNames}
            categoryColors={props.categoryColors}
            currency={props.currency}
          />
        </section>
      </div>

      <section className="flex flex-col gap-3">
        <CardEyebrow>Receita x Despesa</CardEyebrow>
        <IncomeVsExpense weeks={props.weeklySeries} currency={props.currency} />
      </section>

      <div className="grid grid-cols-1 gap-4.5 pb-2.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="flex min-w-0 flex-col gap-3">
          <CardEyebrow>Maiores gastos</CardEyebrow>
          <TopExpenses transactions={props.topExpenses} currency={props.currency} />
        </section>

        <section className="flex min-w-0 flex-col gap-3">
          <CardEyebrow>Exportação</CardEyebrow>
          <ExportCard />
        </section>
      </div>
    </div>
  )
}
