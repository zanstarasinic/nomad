import { ChevronLeft, ChevronRight, Coins, Heart, RefreshCw } from '../lib/icons'
import { useMemo, useState } from 'react'
import BillList from '../components/BillList'
import DailyBars from '../components/DailyBars'
import ForecastCone from '../components/ForecastCone'
import WidgetErrorBoundary from '../components/WidgetErrorBoundary'
import NomadLogo from '../components/NomadLogo'
import { eur, getBudgets, getSubs, getTransactions, syncNow, type Overview as Data, type Tx } from '../lib/api'
import { useData } from '../lib/useData'
import type { Weather } from '../lib/weather'
import { catLabel, locale, plural, t } from '../lib/i18n'
import { BUDGET_COLOR } from '../lib/weather'

export const shift = (m: string, by: number) => {
  const [y, mo] = m.split('-').map(Number)
  const n = y * 12 + mo - 1 + by
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
}
const parts = (t: Tx) => t.splits.length ? t.splits : [{ category: t.category, amount: t.effective_amount }]
export const monthName = (m: string) => { const s = new Date(`${m}-01T12:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1) }
const days = (n: number) => plural(n, ['dan', 'dneva', 'dnevi', 'dni'], ['day', 'days'])

export type Go = (page: 'Transactions' | 'Subscriptions', filter?: { category?: string; month?: string }) => void

export default function Overview({ data, month, setMonth, thisMonth, reload, go, weather }: { data: Data; month: string; setMonth: (m: string) => void; thisMonth: string; reload: () => Promise<void>; go: Go; weather: Weather }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const shown = data.month
  const subs = useData(getSubs, 'subs')
  const recent = useData(() => getTransactions({}), 'all-tx')
  const txs = useData(() => getTransactions({ month: shown }).then(list => ({ month: shown, list })), shown)
  const budgets = useData(() => getBudgets(shown).catch(() => null), 'budgets' + shown)
  const { safe_to_spend: safe, burn_rate: burn, monte_carlo: mc } = data
  const ready = txs.data?.month === shown

  const { spent, categories } = useMemo(() => {
    const byCat = new Map<string, number>()
    for (const t of ready ? txs.data!.list : []) {
      if (t.is_internal_transfer || t.effective_amount >= 0) continue
      for (const p of parts(t)) byCat.set(p.category, (byCat.get(p.category) ?? 0) - p.amount)
    }
    const categories = [...byCat].map(([name, value]) => ({ name, value })).filter(c => c.value > .005).sort((a, b) => b.value - a.value)
    return { spent: categories.reduce((n, c) => n + c.value, 0), categories }
  }, [ready, txs.data])

  const current = shown === thisMonth
  const target = burn.monthly_variable_target
  const known = burn.series.filter(p => p.actual_cumulative !== null).length
  const used = burn.series[known - 1]?.actual_cumulative ?? 0
  const plan = current ? burn.series[known - 1]?.ideal_cumulative ?? 0 : target
  const bills = current ? [...safe.unpaid_bills_list].sort((a, b) => a.next_expected_date.localeCompare(b.next_expected_date)) : []
  const top = categories.slice(0, 5), biggest = top[0]?.value || 1
  const synced = data.accounts.map(a => a.balance_updated_at).filter(Boolean).sort()[0]
  const changed = () => Promise.all([reload(), subs.reload()]).then(() => {})
  const left = Math.max(target - used, 0), planLeft = Math.max(target - plan, 0)
  const SEG = 20, filled = Math.round(left / target * SEG)

  async function sync() {
    setBusy(true); setProblem('')
    try {
      const result = await syncNow()
      setProblem(Object.entries(result).filter(([, r]) => r.status === 'error')
        .map(([id, r]) => `${id === 'nlb_eur' ? 'NLB' : 'Revolut'}: ${r.error}`).join(' · '))
      await Promise.all([reload(), txs.reload(), subs.reload(), recent.reload()])
    } catch (e) { setProblem((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <main className="pull-shift relative z-[1] flex-1 min-w-0 px-4 pt-4 md:px-10 md:pt-8 pb-tab max-w-[1100px] mx-auto">
      <h1 className="sr-only">{t('Pregled', 'Overview')}</h1>
      {/* phone: app name on top; pull the page down to sync */}
      <div className="desk:hidden mb-4 flex justify-center"><NomadLogo /></div>
      <header className="flex items-center gap-3">
        <div className="flex items-center gap-1 flex-1 justify-between bg-surface shadow-[inset_0_0_0_2px_#2C2870] desk:flex-none desk:justify-start desk:bg-transparent desk:shadow-none desk:mr-auto desk:-ml-2">
          <button aria-label={t('Prejšnji mesec', 'Previous month')} className="p-3 desk:p-2 text-[#2CE8F5] hover:bg-[#221E5C]" onClick={() => setMonth(shift(month, -1))}><ChevronLeft size={24} /></button>
          <span className="px text-[12px] sm:text-[14px] min-w-[150px] text-center whitespace-nowrap uppercase">{monthName(month)}</span>
          <button aria-label={t('Naslednji mesec', 'Next month')} className="p-3 desk:p-2 text-[#2CE8F5] hover:bg-[#221E5C] disabled:opacity-25 disabled:hover:bg-transparent" disabled={month >= thisMonth} onClick={() => setMonth(shift(month, 1))}><ChevronRight size={24} /></button>
        </div>
        <button className="btn hidden desk:inline-flex" onClick={sync} disabled={busy} aria-busy={busy}
          title={synced ? `${t('Zadnja sinhronizacija', 'Last sync')} ${new Date(synced).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })}` : t('Še ni sinhronizirano', 'Not synced yet')}>
          <RefreshCw size={16} className={busy ? 'animate-spin' : ''} /><span className="hidden sm:inline">{busy ? t('Nalagam …', 'Loading …') : t('Sinhroniziraj', 'Sync')}</span><span className="sr-only sm:hidden">{t('Sinhroniziraj', 'Sync')}</span></button>
      </header>
      {problem && <p role="alert" className="mt-4 card !py-3 text-[#FFD23F] break-words">{problem}</p>}

      <section className="card mt-5 desk:mt-8 !p-6 sm:!p-9" title={current ? t(`Na računih ${eur(safe.total_liquid)} − obveznosti ${eur(safe.unpaid_fixed_bills)} − varčevanje ${eur(safe.monthly_savings_target)}, razdeljeno na ${safe.remaining_days} ${days(safe.remaining_days)}`, `Balances ${eur(safe.total_liquid)} − bills ${eur(safe.unpaid_fixed_bills)} − savings ${eur(safe.monthly_savings_target)}, spread over ${safe.remaining_days} ${days(safe.remaining_days)}`) : undefined}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="px text-[10px] sm:text-[11px] text-[#2CE8F5] uppercase">{current ? t('Varno za porabo danes', 'Safe to spend today') : t('Porabljeno ta mesec', 'Spent this month')}</p>
          <p className="px text-[10px] sm:text-[11px] uppercase" style={{ color: 'var(--hp)' }}><span className="blink">●</span> {weather.label}</p>
        </div>
        <p className="mt-6 flex items-center gap-4 sm:gap-6">
          <Coins size={56} className="text-[#FFD23F] hidden sm:block" />
          <span className="px num text-[40px] sm:text-[64px] leading-none text-[#FFD23F] [text-shadow:5px_5px_0_#7A2A52]">{current ? eur(safe.daily_safe_to_spend) : eur(spent, 0)}</span>
        </p>
        <p className="mt-6 text-[18px] text-text-secondary">{weather.line}{current && <> {t('Še', '')} <span className="num text-text-primary">{safe.remaining_days}</span> {days(safe.remaining_days)} {t('do konca meseca.', 'left in the month.')}</>}</p>
      </section>

      <div className="mt-6 grid gap-6 md:grid-cols-[1fr_1.5fr]">
        <WidgetErrorBoundary><section className="card h-full flex flex-col" aria-labelledby="month-title">
          <h2 id="month-title">{t('Ta mesec', 'This month')}</h2>
          <p className="mt-4 flex items-center gap-3"><Heart size={28} style={{ color: 'var(--hp)' }} /><span className="px num text-[22px]" style={{ color: 'var(--hp)' }}>{eur(left, 0)}</span></p>
          <p className="text-[16px] text-text-secondary mt-2">{t('še ostane od', 'left of')} <span className="num text-text-primary">{eur(target, 0)}</span> · {t('porabljeno', 'spent')} <span className="num text-text-primary">{eur(used, 0)}</span></p>
          <div className="mt-auto pt-6">
            <div className="relative flex gap-[3px] h-6" role="img" aria-label={t(`Ostane ${eur(left, 0)} od ${eur(target, 0)}${current ? `, po planu bi ostalo ${eur(planLeft, 0)}` : ''}.`, `${eur(left, 0)} of ${eur(target, 0)} left${current ? `, ${eur(planLeft, 0)} by plan` : ''}.`)}>
              {Array.from({ length: SEG }, (_, i) => <span key={i} className="flex-1" style={{ background: i < filled ? 'var(--hp)' : '#221E5C' }} />)}
              {current && planLeft < target && <span className="absolute -top-4 -translate-x-1/2 text-[#F4F1E8] text-[12px] leading-none" style={{ left: `${planLeft / target * 100}%` }} title={t(`Po planu bi ostalo ${eur(planLeft, 0)}`, `${eur(planLeft, 0)} should be left by plan`)}>▼</span>}
            </div>
            {current && <p className="text-[14px] text-text-secondary mt-3">▼ = {t('koliko bi moralo ostati danes', 'what should be left today')} (<span className="num">{eur(planLeft, 0)}</span>). {t('Naročnine niso štete.', 'Subscriptions not counted.')}</p>}
          </div>
        </section></WidgetErrorBoundary>
        <WidgetErrorBoundary>{recent.data ? <DailyBars list={recent.data} /> : <section className="card h-[260px]" />}</WidgetErrorBoundary>
      </div>

      {current && mc && mc.forecast_series.length > 0 && <WidgetErrorBoundary><ForecastCone f={mc} monthLabel={new Date(`${shown}-01T12:00`).toLocaleDateString(locale(), { month: 'short' }).replace('.', '') + t('.', '')}
            actual={burn.series.filter(p => p.actual_cumulative !== null).map(p => ({ day: p.day, value: p.actual_cumulative! }))} /></WidgetErrorBoundary>}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {current && <WidgetErrorBoundary><section className="card" aria-labelledby="bills-title">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h2 id="bills-title">{t('Prihaja', 'Coming up')}</h2>
            <button className="px text-[10px] text-text-secondary hover:text-[#FFD23F] uppercase" onClick={() => go('Subscriptions')}>{t('Vse ▸', 'All ▸')}</button>
          </div>
          <BillList bills={bills} hidden={subs.data?.hidden ?? []} changed={changed} limit={3}
            hikes={new Set((subs.data?.subscriptions ?? []).filter(s => s.price_hike).map(s => s.merchant_clean))}
            pool={{ daily: safe.daily_safe_to_spend, free: safe.free_pool, days: safe.remaining_days }} />
        </section></WidgetErrorBoundary>}

        <WidgetErrorBoundary className={current ? '' : 'md:col-span-2'}><section className={`card ${current ? '' : 'md:col-span-2'}`} aria-labelledby="cat-title">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h2 id="cat-title">{t('Kategorije', 'Categories')}</h2>
            <button className="px text-[10px] text-text-secondary hover:text-[#FFD23F] uppercase" onClick={() => go('Transactions', { month: shown })}>{t('Vse ▸', 'All ▸')}</button>
          </div>
          {txs.error ? <p role="alert" className="text-[#FFD23F]">{txs.error}</p>
            : !top.length ? <p className="text-text-secondary py-2">{ready ? t('Ta mesec še ni porabe.', 'No spending this month yet.') : t('Nalagam …', 'Loading …')}</p>
            : <ul className="-mx-2">
              {top.map(c => { const b = budgets.data?.month === shown ? budgets.data.budgets.find(x => x.category === c.name) : undefined
                return <li key={c.name}>
                <button onClick={() => go('Transactions', { category: c.name, month: shown })} aria-label={`${catLabel(c.name)}: ${eur(c.value)}${b ? ` / ${eur(b.limit, 0)}` : ''}. ${t('Odpri transakcije', 'Open transactions')}`}
                  className="group w-full grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-2 py-2 text-left hover:bg-[#221E5C]">
                  <span className="truncate text-[17px]"><span className="text-[#FFD23F] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">▸ </span>{catLabel(c.name)}</span>
                  <span className="num text-[17px] text-[#FFD23F]">{eur(c.value, 0)}{b && <span className="text-[14px] text-text-secondary" title={t('Proračun', 'Budget')}> / <span style={{ color: BUDGET_COLOR[b.status] }}>{eur(b.limit, 0)}{b.status !== 'ok' && <span aria-hidden="true">{b.status === 'over' ? ' ▲' : ' !'}</span>}</span></span>}</span>
                  <span className="col-span-2 h-3 bg-[#0B0A1F]"><span className="rise blocks-x block h-full origin-left text-[#2CE8F5]" style={{ width: `${Math.max(Math.round(c.value / biggest * 100), 3)}%` }} /></span>
                </button>
              </li> })}
            </ul>}
        </section></WidgetErrorBoundary>
      </div>
    </main>
  )
}
