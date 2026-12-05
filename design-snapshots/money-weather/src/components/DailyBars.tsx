import { useMemo, useState } from 'react'
import { eur, type Tx } from '../lib/api'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const H = 120

/** Last 30 days, one bar per day (like Screen Time): today in full blue, a dashed line at the daily average. */
export default function DailyBars({ list, sky = false }: { list: Tx[]; sky?: boolean }) {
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
  const name = (d: Date) => d.toLocaleDateString('sl-SI', { weekday: 'long', day: 'numeric', month: 'long' })
  const move = (by: number) => { const i = days.findIndex(x => x.key === (on ?? todayKey)); setOn(days[Math.max(0, Math.min(days.length - 1, i + by))].key) }

  const c = sky ? { lit: '#FFFFFF', dim: 'rgba(255,255,255,.22)', base: 'rgba(255,255,255,.5)', zero: 'rgba(255,255,255,.25)', line: 'rgba(255,255,255,.55)' }
    : { lit: '#0071E3', dim: '#D6E8FB', base: '#A9CDF5', zero: '#E8E8ED', line: '#AEAEB2' }
  return <section className={sky ? 'frost rounded-[22px] p-5 sm:p-6 on-sky' : 'card'} aria-labelledby="days-title">
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
      <h2 id="days-title" className="text-[15px] font-semibold">Zadnjih 30 dni</h2>
      <p className={`text-[14px] ${sky ? 'soft' : 'text-text-secondary'}`}>povprečno <span className={`num ${sky ? 'text-white' : 'text-text-primary'}`}>{eur(avg, 0)}</span> na dan</p>
    </div>
    <p className={`text-[13px] mt-1 h-5 ${sky ? 'soft' : 'text-text-secondary'}`} aria-live="polite">
      {hit ? <><span className="capitalize">{name(hit.d)}</span> · <span className={`num font-medium ${sky ? 'text-white' : 'text-text-primary'}`}>{eur(hit.v)}</span></> : 'Pokaži ali tapni dan za znesek.'}
    </p>
    <div className="relative mt-4 outline-none" role="group" tabIndex={0} aria-label="Poraba po dnevih, zadnjih 30 dni. Puščici levo in desno premikata dan."
      onMouseLeave={() => setOn(null)} onBlur={() => setOn(null)}
      onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(e.key === 'ArrowRight' ? 1 : -1) } }}>
      <div className="absolute left-0 right-0 border-t border-dashed pointer-events-none z-[1]" style={{ bottom: 22 + avg / max * H, borderColor: c.line }} aria-hidden="true" />
      <div className="flex items-end gap-[3px] sm:gap-1" style={{ height: H }}>
        {days.map(x => { const lit = x.key === on || (!on && x.key === todayKey)
          return <button key={x.key} tabIndex={-1} className="flex-1 h-full flex items-end" aria-label={`${name(x.d)}: ${eur(x.v)}`}
            onPointerEnter={() => setOn(x.key)} onPointerDown={() => setOn(x.key)}>
            {x.v > 0
              ? <span className="rise-y w-full rounded-t-[5px] rounded-b-[2px] transition-colors duration-150" style={{ height: Math.max(x.v / max * H, 4), background: lit ? c.lit : on ? c.dim : c.base }} />
              : <span className="w-full h-[3px] rounded-full" style={{ background: c.zero }} />}
          </button> })}
      </div>
      <div className="flex gap-[3px] sm:gap-1 mt-2 h-4" aria-hidden="true">
        {days.map(x => <span key={x.key} className={`flex-1 text-center text-[11px] whitespace-nowrap overflow-visible ${x.key === todayKey ? (sky ? 'text-white font-medium' : 'text-text-primary font-medium') : (sky ? 'soft' : 'text-text-secondary')}`}>
          {x.key === todayKey ? 'danes' : x.d.getDay() === 1 && days.indexOf(x) < days.length - 3 ? `${x.d.getDate()}.` : ''}</span>)}
      </div>
    </div>
  </section>
}
