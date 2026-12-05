import type { ReactNode } from 'react'
import { eur, type Forecast } from '../lib/api'

const CYAN = '#2CE8F5', YELLOW = '#FFD23F'
const WD = ['pon', 'tor', 'sre', 'čet', 'pet', 'sob', 'ned']
const d = (iso: string) => new Date(iso + 'T12:00')
const short = (iso: string) => d(iso).toLocaleDateString('sl-SI', { day: 'numeric', month: 'short' })
const withDay = (iso: string) => `${WD[(d(iso).getDay() + 6) % 7]} ${short(iso)}`
const SHOWN = 6
const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

const Step = ({ n, title, children }: { n: number; title: string; children: ReactNode }) =>
  <li className="grid grid-cols-[32px_1fr] gap-x-3">
    <span className="px text-[12px] text-[#0B0A1F] bg-[#FFD23F] w-7 h-7 grid place-items-center">{n}</span>
    <div className="min-w-0"><h3 className="text-[16px] font-semibold leading-7">{title}</h3><div className="mt-2 text-[15px] text-text-secondary space-y-3">{children}</div></div>
  </li>

/** "How is this calculated?": the forecast in three plain steps, each with the owner's own numbers. */
export default function ForecastHow({ f, shift }: { f: Forecast; shift: number }) {
  const e = f.explain!
  const target = f.monthly_variable_target
  const topAvg = Math.max(...e.weekdays.map(w => w.average), 1)
  const bins = e.histogram.map(b => ({ ...b, from: b.from + shift, to: b.to + shift }))
  const most = Math.max(...bins.map(b => b.count), 1)
  // the axis also reaches the limit, so a limit far below every outcome shows as a real gap
  const lo = Math.min(bins[0].from, target * 0.9), hi = Math.max(bins[bins.length - 1].to, target * 1.1)
  const pos = (v: number) => `${Math.min(Math.max((v - lo) / (hi - lo || 1), 0), 1) * 100}%`
  const s = f.forecast_series, end = s[s.length - 1]
  const mid = end.p50 + shift, q1 = end.p25 + shift, q3 = end.p75 + shift
  const extra = e.example.length - SHOWN

  return <ol className="mt-6 pt-6 border-t-2 border-[#221E5C] space-y-8">
    <Step n={1} title="Pogledam tvoje pretekle dni">
      <p>Od <span className="num text-text-primary">{short(e.history_from)}</span> do <span className="num text-text-primary">{short(e.history_to)}</span>: <span className="num text-text-primary">{f.history_days}</span> dni, odkar imam podatke z obeh računov. Tako izgleda tvoj povprečen dan v tednu:</p>
      <div className="grid grid-cols-7 gap-2 max-w-[560px]" role="img" aria-label={e.weekdays.map(w => `${WD[w.weekday]} ${eur(w.average, 0)}`).join(', ')}>
        {e.weekdays.map(w => <div key={w.weekday} className="flex flex-col items-center gap-1.5" title={`${w.days} dni, od tega ${w.zero_days} brez porabe. Največ ${eur(w.max, 0)}.`}>
          <span className="num text-[13px] text-text-primary">{eur(w.average, 0)}</span>
          <span className="w-full h-16 flex items-end bg-[#0B0A1F]"><span className="blocks-y w-full" style={{ height: `${Math.max(w.average / topAvg * 100, 4)}%`, color: CYAN }} /></span>
          <span className="text-[13px]">{WD[w.weekday]}</span>
          <span className="text-[11px] text-center leading-tight">{w.zero_days}× €0</span>
        </div>)}
      </div>
      <p className="text-[13px]">»€0« = dnevi brez porabe. Tudi te štejem, ker so del tvojega običajnega meseca.</p>
    </Step>

    <Step n={2} title="Preostale dni napolnim s tvojimi preteklimi dnevi">
      <p>Za vsak dan do konca meseca naključno izberem en tvoj pretekli dan z istim dnem v tednu in vzamem njegovo porabo. Takole izgleda en možen mesec:</p>
      <ul className="max-w-[480px] divide-y divide-[#221E5C] text-[14px]">
        {e.example.slice(0, SHOWN).map(x => <li key={x.date} className="grid grid-cols-[96px_1fr_auto] gap-3 py-1.5">
          <span className="num text-text-primary">{withDay(x.date)}</span><span>← kot {withDay(x.from)}</span><span className="num text-text-primary">{eur(x.amount)}</span>
        </li>)}
        {extra > 0 && <li className="py-1.5">… in še <span className="num">{extra}</span> dni</li>}
        <li className="grid grid-cols-[1fr_auto] gap-3 py-2 text-text-primary"><span>Do danes <span className="num">{eur(f.actual_mtd + shift, 0)}</span> + ti dnevi = konec meseca</span><span className="num">{eur(e.example_end + shift, 0)}</span></li>
      </ul>
    </Step>

    <Step n={3} title={`To ponovim ${thousands(e.sims)}-krat`}>
      <p>Vsakič izberem druge dni, zato dobim <span className="num text-text-primary">{thousands(e.sims)}</span> možnih koncev meseca. Višji stolpec pomeni, da se je tak konec zgodil večkrat:</p>
      <figure className="max-w-[640px]" aria-label={`Možni konci meseca od ${eur(lo, 0)} do ${eur(hi, 0)}; najpogosteje okoli ${eur(mid, 0)}; meja ${eur(target, 0)}.`}>
        <div className="relative h-28 mt-6">
          {bins.map((b, i) => { const inside = b.to >= q1 && b.from <= q3
            return <span key={i} className="absolute bottom-0" title={`${eur(b.from, 0)}–${eur(b.to, 0)}: ${b.count}×`}
              style={{ left: pos(b.from), width: `calc(${(b.to - b.from) / (hi - lo) * 100}% - 2px)`, height: `${Math.max(b.count / most * 100, b.count ? 3 : 0)}%`,
                background: b.to <= target ? '#3DFF7A' : inside ? CYAN : '#1D6F86' }} /> })}
          <span className="absolute -top-5 bottom-0 border-l-2 border-dashed" style={{ left: pos(target), borderColor: YELLOW }} />
          <span className="absolute -top-6 text-[12px] font-semibold whitespace-nowrap" style={{ left: pos(target), color: YELLOW, transform: 'translateX(-50%)' }}>meja {eur(target, 0)}</span>
          <span className="absolute -bottom-5 text-[12px] font-semibold -translate-x-1/2 whitespace-nowrap text-text-primary" style={{ left: pos(mid) }}>▲ {eur(mid, 0)}</span>
        </div>
        <div className="flex justify-between mt-6 text-[12px]"><span className="num">{eur(lo, 0)}</span><span className="num">{eur(hi, 0)}</span></div>
      </figure>
      <p>Na sredini je <span className="num text-text-primary">{eur(mid, 0)}</span>, polovica izidov je med <span className="num text-text-primary">{eur(q1, 0)}</span> in <span className="num text-text-primary">{eur(q3, 0)}</span> (svetlejši stolpci).{' '}
        {e.within === 0 ? <>Noben izid ne ostane pod mejo <span className="num text-text-primary">{eur(target, 0)}</span>.</>
          : <>Pod mejo <span className="num text-text-primary">{eur(target, 0)}</span> ostane <span className="num" style={{ color: '#3DFF7A' }}>{e.within}</span> od {thousands(e.sims)} (zeleni stolpci).</>}</p>
    </Step>

    <li className="text-[14px] text-text-secondary bg-[#0B0A1F] p-4 shadow-[inset_0_0_0_2px_#221E5C]">
      <span className="text-text-primary font-semibold">Ni všteto:</span> naročnine in stalni stroški (te vidiš pod »Prihaja«), prenosi med tvojimi računi in nakazila prijateljem (P2P / Flik). Napoved ne ve za izjeme, ki jih načrtuješ, npr. potovanje.
      <span className="block mt-1 text-text-primary">Če začneš porabljati manj, se bo napoved vsak dan sproti popravila.</span>
    </li>
  </ol>
}
