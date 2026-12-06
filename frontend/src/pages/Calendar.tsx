import { ChevronLeft, ChevronRight } from '../lib/icons'
import { useEffect, useMemo, useState } from 'react'
import Cargo from '../components/Cargo'
import MonthCalendar from '../components/MonthCalendar'
import { catLabel, locale, t } from '../lib/i18n'
import { eur, getTransactions, type Overview as Data, type Tx } from '../lib/api'
import { useData } from '../lib/useData'

import { monthName, shift } from './Overview'
const parts = (t: Tx) => t.splits.length ? t.splits : [{ category: t.category, amount: t.effective_amount }]
export default function Calendar({ data, month, setMonth, thisMonth }: { data: Data; month: string; setMonth: (m: string) => void; thisMonth: string }) {
  const shown = data.month
  const txs = useData(() => getTransactions({ month: shown }).then(list => ({ month: shown, list })), shown)
  const { safe_to_spend: safe, burn_rate: burn } = data
  const length = burn.series.length
  const known = burn.series.filter(p => p.actual_cumulative !== null).length
  const [day, setDay] = useState(Math.max(known, 1))
  useEffect(() => setDay(Math.max(known, 1)), [shown, known])
  const [over, setOver] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  useEffect(() => { setOver(null); setPinned(null) }, [shown])
  const ready = txs.data?.month === shown
  const list = ready ? txs.data!.list : null

  const { days, categories } = useMemo(() => {
    const days = Array<number>(length).fill(0), byCat = new Map<string, number[]>()
    for (const t of list ?? []) {
      if (t.is_internal_transfer || t.effective_amount >= 0) continue
      const d = +t.timestamp.slice(8, 10) - 1
      if (d >= length) continue
      for (const p of parts(t)) {
        const row = byCat.get(p.category) ?? Array<number>(length).fill(0)
        row[d] -= p.amount; days[d] -= p.amount; byCat.set(p.category, row)
      }
    }
    const run = (v: number[]) => v.reduce<number[]>((a, n) => [...a, a[a.length - 1] + n], [0])
    const all = [...byCat].map(([name, v]) => ({ name, names: [name], total: run(v) })).sort((a, b) => b.total[length] - a.total[length])
    const rest = all.slice(6)
    const categories = rest.length ? [...all.slice(0, 6), { name: t(`Še ${rest.length}`, `${rest.length} more`), names: rest.map(r => r.name), total: rest[0].total.map((_, i) => rest.reduce((n, r) => n + r.total[i], 0)) }] : all
    return { days, categories }
  }, [list, length])

  const target = burn.monthly_variable_target
  const variable = useMemo(() => [0, ...burn.series.slice(0, known).map(p => p.actual_cumulative ?? 0)], [burn, known])
  const daily = useMemo(() => variable.slice(1).map((v, i) => v - variable[i]).concat(Array(Math.max(length - known, 0)).fill(0)), [variable, length, known])
  const current = shown === thisMonth, ahead = day > known
  const past = Math.min(day, Math.max(known, 1))
  const name = (d: number) => new Date(`${shown}-${String(d).padStart(2, '0')}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
  const payments = (list ?? []).filter(t => !t.is_internal_transfer && t.effective_amount < 0 && +t.timestamp.slice(8, 10) === day)
    .sort((a, b) => a.effective_amount - b.effective_amount)
  const bills = current ? safe.unpaid_bills_list.filter(b => b.next_expected_date.startsWith(shown)) : []
  const active = over ?? pinned
  const chosenTotal = categories.find(c => c.name === active)?.total
  const focus = chosenTotal ? chosenTotal.slice(1).map((v, i) => v - chosenTotal[i]) : null
  const dueOn = bills.filter(b => +b.next_expected_date.slice(8, 10) === day)
  const scale = Math.max(...categories.map(c => c.total[length]), 1)

  return (
    <main className="relative flex-1 min-w-0 px-4 pt-4 md:px-12 md:pt-10 pb-tab max-w-[1360px] mx-auto">
      <header className="on-sky flex flex-wrap items-center gap-3 min-h-[56px] md:min-h-[88px]">
        <h1 className="sr-only">{t('Koledar', 'Calendar')}</h1>
        <div className="flex items-center gap-1 mr-auto -ml-2">
          <button aria-label={t('Prejšnji mesec', 'Previous month')} className="p-3 md:p-2 rounded-full hover:bg-white/15" onClick={() => setMonth(shift(month, -1))}><ChevronLeft size={20} strokeWidth={1.75} /></button>
          <span className="px text-[12px] sm:text-[14px] min-w-[150px] text-center whitespace-nowrap uppercase">{monthName(month)}</span>
          <button aria-label={t('Naslednji mesec', 'Next month')} className="p-3 md:p-2 rounded-full hover:bg-surface-hover disabled:opacity-30" disabled={month >= thisMonth} onClick={() => setMonth(shift(month, 1))}><ChevronRight size={20} strokeWidth={1.75} /></button>
        </div>
      </header>
      <section className="mt-3 md:mt-10"><MonthCalendar month={shown} length={length} known={known} spent={days} variable={daily} budget={target / length} bills={bills}
        day={day} setDay={setDay} focus={focus} isToday={d => current && d === known} /></section>

      {txs.error ? <div className="mt-8 space-y-3"><p role="alert" className="text-[#FFD23F]">{txs.error}</p><button className="btn !bg-surface-hover" onClick={txs.reload}>{t('Poskusi znova', 'Try again')}</button></div>
        : <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_1.35fr] lg:gap-20">
          <section className="min-w-0">
            <div className="flex items-baseline justify-between gap-4 mb-5"><h2 className="text-lg font-semibold">{name(day)}</h2><span className="num text-lg font-semibold text-[#2CE8F5]">{eur(ahead ? dueOn.reduce((n, b) => n + b.amount, 0) : days[day - 1] ?? 0)}</span></div>
            {ahead ? <ul className="lg:min-h-[220px]">
              {dueOn.map((b, i) => <li key={i} className="flex justify-between gap-4 py-2.5 text-[15px]"><span className="truncate">{b.merchant_clean} <span className="text-text-secondary">· {t('pričakovano', 'expected')}</span></span><span className="num">{eur(b.amount)}</span></li>)}
            </ul> : <ul className="lg:min-h-[220px]">
              {payments.slice(0, 5).map(t => <li key={t.id} className="flex justify-between gap-4 py-2.5 text-[15px]"><span className="truncate" title={`${t.merchant_clean} · ${catLabel(t.category)}`}>{t.merchant_clean}</span><span className="num">{eur(-t.effective_amount)}</span></li>)}
              {payments.length > 5 && <li className="num flex justify-between gap-4 py-2.5 text-text-secondary"><span>{t(`Še ${payments.length - 5}`, `${payments.length - 5} more`)}</span><span>{eur(payments.slice(5).reduce((n, t) => n - t.effective_amount, 0))}</span></li>}
              {ready && !payments.length && <li className="py-2.5 text-text-secondary">{t('Ta dan ni porabe', 'No spending this day')}</li>}
            </ul>}
          </section>
          <section className="min-w-0">
            <h2 className="text-lg font-semibold mb-5">{t(`Poraba po kategorijah do ${past}. dne`, `Spending by category up to day ${past}`)}</h2>
            {categories.length ? <Cargo on={active} hover={setOver} pick={n => setPinned(pinned === n ? null : n)} scale={scale} items={categories.map(c => ({ name: c.name, value: c.total[past] }))} /> : <p className="text-text-secondary">{ready ? t('Še nič porabljeno', 'Nothing spent yet') : t('Nalagam …', 'Loading …')}</p>}
          </section>
        </div>}
    </main>
  )
}
