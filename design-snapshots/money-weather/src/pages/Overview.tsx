import { ChevronLeft, ChevronRight, CloudLightning, CloudSun, RefreshCw, Sun } from 'lucide-react'
import { useMemo, useState } from 'react'
import BillList from '../components/BillList'
import DailyBars from '../components/DailyBars'
import WidgetErrorBoundary from '../components/WidgetErrorBoundary'
import { eur, getSubs, getTransactions, syncNow, type Overview as Data, type Tx } from '../lib/api'
import { useData } from '../lib/useData'
import type { Weather } from '../lib/weather'

export const shift = (m: string, by: number) => {
  const [y, mo] = m.split('-').map(Number)
  const n = y * 12 + mo - 1 + by
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
}
const parts = (t: Tx) => t.splits.length ? t.splits : [{ category: t.category, amount: t.effective_amount }]
export const monthName = (m: string) => { const s = new Date(`${m}-01T12:00`).toLocaleDateString('sl-SI', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1) }
const days = (n: number) => n === 1 ? 'dan' : n === 2 ? 'dneva' : n <= 4 ? 'dnevi' : 'dni'
const ICON = { clear: Sun, mixed: CloudSun, storm: CloudLightning }

export type Go = (page: 'Transactions' | 'Subscriptions', filter?: { category?: string; month?: string }) => void

export default function Overview({ data, month, setMonth, thisMonth, reload, go, weather }: { data: Data; month: string; setMonth: (m: string) => void; thisMonth: string; reload: () => Promise<void>; go: Go; weather: Weather }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const shown = data.month
  const subs = useData(getSubs, 'subs')
  const recent = useData(() => getTransactions({}), 'all-tx')
  const txs = useData(() => getTransactions({ month: shown }).then(list => ({ month: shown, list })), shown)
  const { safe_to_spend: safe, burn_rate: burn } = data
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
  const Icon = ICON[weather.kind]
  const detail = used > target ? `presežena za ${eur(used - target, 0)}` : current && used > plan * 1.05 ? `${eur(used - plan, 0)} nad planom` : current ? `${eur(plan - used, 0)} pod planom` : `${eur(target - used, 0)} pod mejo`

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
    <main className="relative flex-1 min-w-0 px-5 py-6 md:px-10 md:py-8 max-w-[1100px] mx-auto">
      <header className="on-sky flex items-center gap-3">
        <h1 className="sr-only">Pregled</h1>
        <div className="flex items-center gap-1 mr-auto -ml-2">
          <button aria-label="Prejšnji mesec" className="p-2 rounded-full hover:bg-white/15" onClick={() => setMonth(shift(month, -1))}><ChevronLeft size={20} strokeWidth={1.75} /></button>
          <span className="text-[17px] font-semibold min-w-[120px] text-center whitespace-nowrap">{monthName(month)}</span>
          <button aria-label="Naslednji mesec" className="p-2 rounded-full hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent" disabled={month >= thisMonth} onClick={() => setMonth(shift(month, 1))}><ChevronRight size={20} strokeWidth={1.75} /></button>
        </div>
        <button className="frost inline-flex items-center gap-2 h-9 px-3.5 rounded-full text-sm font-medium text-white hover:bg-white/25 disabled:opacity-60" onClick={sync} disabled={busy} aria-busy={busy}
          title={synced ? `Zadnja sinhronizacija ${new Date(synced).toLocaleString('sl-SI', { dateStyle: 'short', timeStyle: 'short' })}` : 'Še ni sinhronizirano'}>
          <RefreshCw size={15} strokeWidth={1.75} className={busy ? 'animate-spin' : ''} /><span className="hidden sm:inline">{busy ? 'Sinhroniziram …' : 'Sinhroniziraj'}</span><span className="sr-only sm:hidden">Sinhroniziraj</span></button>
      </header>
      {problem && <p role="alert" className="mt-4 text-sm text-white frost rounded-xl px-3 py-2 break-words">{problem}</p>}

      <section className="on-sky mt-10 md:mt-14 text-center" title={current ? `Na računih ${eur(safe.total_liquid)} − obveznosti ${eur(safe.unpaid_fixed_bills)} − varčevanje ${eur(safe.monthly_savings_target)}, razdeljeno na ${safe.remaining_days} ${days(safe.remaining_days)}` : undefined}>
        <p className="inline-flex items-center gap-2 text-[17px] font-medium"><Icon size={20} strokeWidth={1.75} aria-hidden="true" />{weather.label}</p>
        <p className="num text-[84px] md:text-[112px] font-extralight leading-none tracking-[-0.05em] mt-3">{current ? eur(safe.daily_safe_to_spend) : eur(spent, 0)}</p>
        <p className="text-[19px] font-medium mt-3">{current ? 'varno za porabo danes' : 'porabljeno ta mesec'}</p>
        <p className="soft text-[15px] mt-1">{weather.line}{current && <> Še <span className="num">{safe.remaining_days}</span> {days(safe.remaining_days)}.</>}</p>
      </section>

      <div className="mt-10 grid gap-4 md:grid-cols-[1fr_1.6fr]">
        <WidgetErrorBoundary><section className="frost on-sky rounded-[22px] p-5 sm:p-6 flex flex-col" aria-labelledby="month-title">
          <h2 id="month-title" className="text-[15px] font-semibold">Ta mesec</h2>
          <p className="mt-3"><span className="num text-[34px] font-light tracking-[-0.03em]">{eur(used, 0)}</span> <span className="soft text-[15px]">od {eur(target, 0)}</span></p>
          <p className="soft text-[14px] mt-1">{detail}</p>
          <div className="mt-auto pt-6">
            <div className="relative h-1.5 rounded-full bg-white/25" role="img"
              aria-label={`Porabljeno ${eur(used, 0)} od meje ${eur(target, 0)}${current ? `, plan do danes ${eur(plan, 0)}` : ''}.`}>
              <div className="grow-bar absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${Math.min(used / target, 1) * 100}%` }} />
              {current && plan < target && <div className="absolute -top-1.5 -bottom-1.5 w-[3px] -ml-px rounded-full bg-white/70 ring-2 ring-white/20" style={{ left: `${plan / target * 100}%` }} title={`Plan do danes ${eur(plan, 0)}`} />}
            </div>
            {current && <p className="soft text-[12px] mt-2.5">Črtica je plan do danes, <span className="num">{eur(plan, 0)}</span>. Naročnine niso štete.</p>}
          </div>
        </section></WidgetErrorBoundary>
        <WidgetErrorBoundary>{recent.data ? <DailyBars list={recent.data} sky /> : <section className="frost rounded-[22px] h-[230px]" />}</WidgetErrorBoundary>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {current && <WidgetErrorBoundary><section className="card" aria-labelledby="bills-title">
          <div className="flex items-baseline justify-between gap-4 mb-3">
            <h2 id="bills-title" className="text-[17px] font-semibold">Prihaja</h2>
            <button className="text-[14px] text-text-secondary hover:text-text-primary" onClick={() => go('Subscriptions')}>Vse</button>
          </div>
          <BillList bills={bills} hidden={subs.data?.hidden ?? []} changed={changed} limit={3}
            hikes={new Set((subs.data?.subscriptions ?? []).filter(s => s.price_hike).map(s => s.merchant_clean))}
            pool={{ daily: safe.daily_safe_to_spend, free: safe.free_pool, days: safe.remaining_days }} />
        </section></WidgetErrorBoundary>}

        <WidgetErrorBoundary className={current ? '' : 'md:col-span-2'}><section className={`card ${current ? '' : 'md:col-span-2'}`} aria-labelledby="cat-title">
          <div className="flex items-baseline justify-between gap-4 mb-3">
            <h2 id="cat-title" className="text-[17px] font-semibold">Kategorije</h2>
            <button className="text-[14px] text-text-secondary hover:text-text-primary" onClick={() => go('Transactions', { month: shown })}>Vse</button>
          </div>
          {txs.error ? <p role="alert" className="text-sm text-[#B25000]">{txs.error}</p>
            : !top.length ? <p className="text-text-secondary py-2">{ready ? 'Ta mesec še ni porabe.' : 'Nalagam …'}</p>
            : <ul className="-mx-2">
              {top.map(c => <li key={c.name}>
                <button onClick={() => go('Transactions', { category: c.name, month: shown })} aria-label={`${c.name}: ${eur(c.value)}. Odpri transakcije`}
                  className="w-full grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-2 py-2 rounded-xl text-left hover:bg-elevated">
                  <span className="truncate text-[15px]">{c.name}</span>
                  <span className="num text-[15px]">{eur(c.value, 0)}</span>
                  <span className="col-span-2 h-1.5 rounded-full bg-[#F0F0F0]"><span className="rise block h-full rounded-full origin-left bg-[var(--accent)]" style={{ width: `${c.value / biggest * 100}%`, minWidth: 4 }} /></span>
                </button>
              </li>)}
            </ul>}
        </section></WidgetErrorBoundary>
      </div>
    </main>
  )
}
