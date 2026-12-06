import { useMemo, useState } from 'react'
import { locale, t } from '../lib/i18n'
import { eur, type Tx } from '../lib/api'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const BLOCK = 8, ROWS = 16, H = BLOCK * ROWS

/** Last 30 days as stacked pixel blocks (one column per day): today in yellow, a dotted line at the daily average. */
export default function DailyBars({ list }: { list: Tx[]; sky?: boolean }) {
  const [on, setOn] = useState<string | null>(null)
  const { days, avg, max } = useMemo(() => {
    const byDay = new Map<string, number>()
    for (const t of list) {
      if (t.is_internal_transfer || t.effective_amount >= 0) continue
      const d = t.timestamp.slice(0, 10)
      byDay.set(d, (byDay.get(d) ?? 0) - t.effective_amount)
    }
    const today = new Date(); today.setHours(12, 0, 0, 0)
    const days = Array.from({ length: 30 }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - 29 + i); return { d, key: iso(d), v: byDay.get(iso(d)) ?? 0 } })
    const avg = days.reduce((n, x) => n + x.v, 0) / days.length
    return { days, avg, max: Math.max(...days.map(x => x.v), avg, 1) }
  }, [list])
  const todayKey = days[days.length - 1].key
  const hit = days.find(x => x.key === on)
  const name = (d: Date) => d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
  const move = (by: number) => { const i = days.findIndex(x => x.key === (on ?? todayKey)); setOn(days[Math.max(0, Math.min(days.length - 1, i + by))].key) }
  const rows = (v: number) => v <= 0 ? 0 : Math.max(1, Math.round(v / max * ROWS))
  const avgRow = Math.round(avg / max * ROWS)

  return <section className="card h-full" aria-labelledby="days-title">
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
      <h2 id="days-title">{t('Zadnjih 30 dni', 'Last 30 days')}</h2>
      <p className="text-[15px] text-text-secondary">{t('povprečno', 'average')} <span className="num text-[#FFD23F]">{eur(avg, 0)}</span> {t('na dan', 'a day')}</p>
    </div>
    <p className="text-[15px] text-text-secondary mt-2 h-6" aria-live="polite">
      {hit ? <><span className="capitalize">{name(hit.d)}</span> · <span className="num text-text-primary">{eur(hit.v)}</span></> : <>{t('Pokaži ali tapni dan', 'Point at or tap a day')} <span className="blink">▮</span></>}
    </p>
    <div className="relative mt-4 outline-none" role="group" tabIndex={0} aria-label={t('Poraba po dnevih, zadnjih 30 dni. Puščici levo in desno premikata dan.', 'Spending per day, last 30 days. Left and right arrows move the day.')}
      onMouseLeave={() => setOn(null)} onBlur={() => setOn(null)}
      onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(e.key === 'ArrowRight' ? 1 : -1) } }}>
      <div className="absolute left-0 right-0 h-0 border-t-2 border-dotted border-[#FFD23F] pointer-events-none z-[1]" style={{ bottom: 22 + avgRow * BLOCK - 1 }} aria-hidden="true" />
      <div className="flex items-end gap-[3px] sm:gap-1" style={{ height: H }}>
        {days.map(x => { const lit = x.key === on, today = x.key === todayKey, n = rows(x.v)
          return <button key={x.key} tabIndex={-1} className="flex-1 h-full flex items-end" aria-label={`${name(x.d)}: ${eur(x.v)}`}
            onPointerEnter={() => setOn(x.key)} onPointerDown={() => setOn(x.key)}>
            {n > 0
              ? <span className="rise-y blocks-y w-full" style={{ height: n * BLOCK - 2, color: lit ? '#F4F1E8' : today ? '#FFD23F' : on ? '#1D6F86' : '#2CE8F5' }} />
              : <span className="w-full h-[2px] bg-[#2C2870]" />}
          </button> })}
      </div>
      <div className="flex gap-[3px] sm:gap-1 mt-2 h-4" aria-hidden="true">
        {days.map(x => <span key={x.key} className={`flex-1 text-center text-[12px] whitespace-nowrap overflow-visible ${x.key === todayKey ? 'text-[#FFD23F]' : 'text-text-secondary'}`}>
          {x.key === todayKey ? t('danes', 'today') : x.d.getDay() === 1 && days.indexOf(x) < days.length - 3 ? t(`${x.d.getDate()}.`, `${x.d.getDate()}`) : ''}</span>)}
      </div>
    </div>
  </section>
}
