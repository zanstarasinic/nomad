import { useState } from 'react'
import { Days, State, Title } from '../components/ui'
import { eur, getPatterns } from '../lib/api'
import { useData } from '../lib/useData'

const DAY: Record<string, string> = { Mon: 'Ponedeljek', Tue: 'Torek', Wed: 'Sreda', Thu: 'Četrtek', Fri: 'Petek', Sat: 'Sobota', Sun: 'Nedelja' }

export default function Patterns() {
  const [days, setDays] = useState(90)
  const { data, error, reload } = useData(() => getPatterns(days), String(days))
  const rows = (data?.category_comparison ?? []).filter(r => r.current > 0 || r.monthly_average > 0).slice(0, 8)
  const max = Math.max(...rows.map(r => Math.max(r.current, r.monthly_average)), 1)
  const week = data?.by_weekday ?? []
  const top = Math.max(...week.map(d => d.average_spend), 1)
  return <main className="page">
    <Title name="Vzorci" />
    {error || !data ? <State error={error} retry={reload} /> : <div className="grid gap-5 lg:grid-cols-2 items-start">
      <section className="card" aria-labelledby="cmp">
        <h2 id="cmp" className="text-[17px] font-semibold">Ta mesec proti povprečju</h2>
        <p className="text-[13px] text-text-secondary mt-1">Črta je tvoj povprečen mesec v zadnjih 90 dneh.</p>
        <ul className="mt-5 space-y-4">
          {rows.map(r => { const over = r.current > r.monthly_average
            return <li key={r.category} aria-label={`${r.category}: ta mesec ${eur(r.current, 0)}, povprečje ${eur(r.monthly_average, 0)}`}>
              <div className="flex justify-between gap-3 text-[15px]"><span className="truncate">{r.category}</span>
                <span className="num whitespace-nowrap">{eur(r.current, 0)} <span className="text-text-secondary">/ {eur(r.monthly_average, 0)}</span></span></div>
              <div className="relative mt-2 h-1.5 rounded-full bg-[#221E5C]">
                <div className="rise absolute inset-y-0 left-0 rounded-full origin-left" style={{ width: `${r.current / max * 100}%`, minWidth: r.current > 0 ? 4 : 0, background: over ? '#FF8A1F' : '#2CE8F5' }} />
                {r.monthly_average > 0 && <div className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-[#F4F1E8]" style={{ left: `${r.monthly_average / max * 100}%` }} />}
              </div>
            </li> })}
          {!rows.length && <li className="text-text-secondary">Ni podatkov za primerjavo.</li>}
        </ul>
      </section>
      <section className="card" aria-labelledby="week">
        <div className="flex items-start justify-between gap-3">
          <div><h2 id="week" className="text-[17px] font-semibold">Po dnevih v tednu</h2>
            <p className="text-[13px] text-text-secondary mt-1">Povprečna poraba na dan, brez naročnin.</p></div>
          <Days value={days} set={setDays} options={[30, 90, 180]} />
        </div>
        <ul className="mt-5 space-y-4">
          {week.map(d => <li key={d.weekday}>
            <div className="flex justify-between gap-3 text-[15px]"><span>{DAY[d.weekday] ?? d.weekday}</span><span className="num">{eur(d.average_spend, 0)}</span></div>
            <div className="mt-2 h-1.5 rounded-full bg-[#221E5C]"><div className="rise h-full rounded-full origin-left" style={{ width: `${d.average_spend / top * 100}%`, minWidth: 4, background: d.average_spend === top ? '#2CE8F5' : '#1D6F86' }} /></div>
          </li>)}
        </ul>
      </section>
    </div>}
  </main>
}
