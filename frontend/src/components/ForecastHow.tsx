import type { ReactNode } from 'react'
import { eur, type Forecast } from '../lib/api'
import { locale, t } from '../lib/i18n'

const CYAN = '#2CE8F5', YELLOW = '#FFD23F'
const wd = (i: number) => t(['pon', 'tor', 'sre', 'čet', 'pet', 'sob', 'ned'][i], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i])
const d = (iso: string) => new Date(iso + 'T12:00')
const short = (iso: string) => d(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
const withDay = (iso: string) => `${wd((d(iso).getDay() + 6) % 7)} ${short(iso)}`
const SHOWN = 6
const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, t('.', ','))
const N = ({ children }: { children: ReactNode }) => <span className="num text-text-primary">{children}</span>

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
  const sims = thousands(e.sims)

  return <ol className="mt-6 pt-6 border-t-2 border-[#221E5C] space-y-8">
    <Step n={1} title={t('Pogledam tvoje pretekle dni', 'I look at your past days')}>
      <p>{t('Od', 'From')} <N>{short(e.history_from)}</N> {t('do', 'to')} <N>{short(e.history_to)}</N>: <N>{f.history_days}</N>{' '}
        {t('dni, odkar imam podatke z obeh računov. Tako izgleda tvoj povprečen dan v tednu:', 'days since I have data from both accounts. This is your average day of the week:')}</p>
      <div className="grid grid-cols-7 gap-2 max-w-[560px]" role="img" aria-label={e.weekdays.map(w => `${wd(w.weekday)} ${eur(w.average, 0)}`).join(', ')}>
        {e.weekdays.map(w => <div key={w.weekday} className="flex flex-col items-center gap-1.5"
          title={t(`${w.days} dni, od tega ${w.zero_days} brez porabe. Največ ${eur(w.max, 0)}.`, `${w.days} days, ${w.zero_days} of them without spending. Most ${eur(w.max, 0)}.`)}>
          <span className="num text-[13px] text-text-primary">{eur(w.average, 0)}</span>
          <span className="w-full h-16 flex items-end bg-[#0B0A1F]"><span className="blocks-y w-full" style={{ height: `${Math.max(w.average / topAvg * 100, 4)}%`, color: CYAN }} /></span>
          <span className="text-[13px]">{wd(w.weekday)}</span>
          <span className="text-[11px] text-center leading-tight">{w.zero_days}× €0</span>
        </div>)}
      </div>
      <p className="text-[13px]">{t('»€0« = dnevi brez porabe. Tudi te štejem, ker so del tvojega običajnega meseca.', '"€0" = days without spending. They count too, because they are part of your normal month.')}</p>
    </Step>

    <Step n={2} title={t('Preostale dni napolnim s tvojimi preteklimi dnevi', 'I fill the remaining days with your past days')}>
      <p>{t('Za vsak dan do konca meseca naključno izberem en tvoj pretekli dan z istim dnem v tednu in vzamem njegovo porabo. Takole izgleda en možen mesec:',
        'For each day left in the month I randomly pick one of your past days on the same weekday and take its spending. This is one possible month:')}</p>
      <ul className="max-w-[480px] divide-y divide-[#221E5C] text-[14px]">
        {e.example.slice(0, SHOWN).map(x => <li key={x.date} className="grid grid-cols-[96px_1fr_auto] gap-3 py-1.5">
          <span className="num text-text-primary">{withDay(x.date)}</span><span>← {t('kot', 'like')} {withDay(x.from)}</span><span className="num text-text-primary">{eur(x.amount)}</span>
        </li>)}
        {extra > 0 && <li className="py-1.5">… {t('in še', 'and')} <span className="num">{extra}</span> {t('dni', 'more days')}</li>}
        <li className="grid grid-cols-[1fr_auto] gap-3 py-2 text-text-primary"><span>{t('Do danes', 'So far')} <span className="num">{eur(f.actual_mtd + shift, 0)}</span> + {t('ti dnevi = konec meseca', 'these days = month end')}</span><span className="num">{eur(e.example_end + shift, 0)}</span></li>
      </ul>
    </Step>

    <Step n={3} title={t(`To ponovim ${sims}-krat`, `I repeat this ${sims} times`)}>
      <p>{t('Vsakič izberem druge dni, zato dobim', 'Each time I pick different days, so I get')} <N>{sims}</N>{' '}
        {t('možnih koncev meseca. Višji stolpec pomeni, da se je tak konec zgodil večkrat:', 'possible month ends. A taller bar means that end came up more often:')}</p>
      <figure className="max-w-[640px]" aria-label={t(`Možni konci meseca od ${eur(lo, 0)} do ${eur(hi, 0)}; najpogosteje okoli ${eur(mid, 0)}; meja ${eur(target, 0)}.`,
        `Possible month ends from ${eur(lo, 0)} to ${eur(hi, 0)}; most often around ${eur(mid, 0)}; limit ${eur(target, 0)}.`)}>
        <div className="relative h-28 mt-6">
          {bins.map((b, i) => { const inside = b.to >= q1 && b.from <= q3
            return <span key={i} className="absolute bottom-0" title={`${eur(b.from, 0)}–${eur(b.to, 0)}: ${b.count}×`}
              style={{ left: pos(b.from), width: `calc(${(b.to - b.from) / (hi - lo) * 100}% - 2px)`, height: `${Math.max(b.count / most * 100, b.count ? 3 : 0)}%`,
                background: b.to <= target ? '#3DFF7A' : inside ? CYAN : '#1D6F86' }} /> })}
          <span className="absolute -top-5 bottom-0 border-l-2 border-dashed" style={{ left: pos(target), borderColor: YELLOW }} />
          <span className="absolute -top-6 text-[12px] font-semibold whitespace-nowrap" style={{ left: pos(target), color: YELLOW, transform: 'translateX(-50%)' }}>{t('meja', 'limit')} {eur(target, 0)}</span>
          <span className="absolute -bottom-5 text-[12px] font-semibold -translate-x-1/2 whitespace-nowrap text-text-primary" style={{ left: pos(mid) }}>▲ {eur(mid, 0)}</span>
        </div>
        <div className="flex justify-between mt-6 text-[12px]"><span className="num">{eur(lo, 0)}</span><span className="num">{eur(hi, 0)}</span></div>
      </figure>
      <p>{t('Na sredini je', 'The middle is')} <N>{eur(mid, 0)}</N>{t(', polovica izidov je med', ', half of the outcomes are between')} <N>{eur(q1, 0)}</N> {t('in', 'and')} <N>{eur(q3, 0)}</N> {t('(svetlejši stolpci).', '(lighter bars).')}{' '}
        {e.within === 0 ? <>{t('Noben izid ne ostane pod mejo', 'No outcome stays under the limit of')} <N>{eur(target, 0)}</N>.</>
          : <>{t('Pod mejo', 'Under the limit of')} <N>{eur(target, 0)}</N> {t('ostane', 'stay')} <span className="num" style={{ color: '#3DFF7A' }}>{e.within}</span> {t('od', 'of')} {sims} {t('(zeleni stolpci).', '(green bars).')}</>}</p>
    </Step>

    <li className="text-[14px] text-text-secondary bg-[#0B0A1F] p-4 shadow-[inset_0_0_0_2px_#221E5C]">
      <span className="text-text-primary font-semibold">{t('Ni všteto:', 'Not included:')}</span>{' '}
      {t('naročnine in stalni stroški (te vidiš pod »Prihaja«), prenosi med tvojimi računi in nakazila prijateljem (P2P / Flik). Napoved ne ve za izjeme, ki jih načrtuješ, npr. potovanje.',
        'subscriptions and fixed bills (you see them under "Coming up"), transfers between your own accounts and payments to friends (P2P / Flik). The forecast does not know about exceptions you are planning, such as a trip.')}
      <span className="block mt-1 text-text-primary">{t('Če začneš porabljati manj, se bo napoved vsak dan sproti popravila.', 'If you start spending less, the forecast adjusts every day.')}</span>
    </li>
  </ol>
}
