import { useState } from 'react'
import { eur, type Forecast } from '../lib/api'
import ForecastHow from './ForecastHow'
import { t } from '../lib/i18n'
import { useWidth } from '../lib/useWidth'

const CYAN = '#2CE8F5', YELLOW = '#FFD23F', ALERT = '#FF8A1F', SOFT = '#A6A2D4', TEXT = '#F4F1E8'
const H = 210, L = 2, R = 96, T = 14, B = 22   // plot area leaves room for end labels on the right

type Point = { day: number; value: number }

/** Where this month is heading: the month so far, the most likely path, the likely range, and when it crosses the limit. */
export default function ForecastCone({ f, actual, monthLabel }: { f: Forecast; actual: Point[]; monthLabel: string }) {
  const [ref, W] = useWidth()   // drawn at real size, so labels stay readable at any width
  const [how, setHow] = useState(false)
  // The month line also counts P2P payments the forecast leaves out; start the forecast where the line ends.
  const now = actual[actual.length - 1]?.value ?? f.actual_mtd
  const shift = now - f.actual_mtd
  const s = f.forecast_series.map(p => ({ day: p.day, lo: p.p25 + shift, mid: p.p50 + shift, hi: p.p75 + shift }))
  const end = s[s.length - 1]
  const target = f.monthly_variable_target
  const today = s[0].day
  const cross = now > target ? null : s.find(p => p.mid > target)?.day ?? null
  const overChance = Math.round(100 - (f.prob_within_target ?? 0))

  const top = Math.max(target, end.hi, now, 1) * 1.08
  const x = (day: number) => L + day / f.days_in_month * (W - L - R)
  const y = (v: number) => T + (1 - v / top) * (H - T - B)
  const line = (pts: Point[]) => pts.map(p => `${x(p.day).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const band = `${line(s.map(p => ({ day: p.day, value: p.hi })))} ${line([...s].reverse().map(p => ({ day: p.day, value: p.lo })))}`
  const crossBelow = cross !== null && cross - today >= 5          // keep the two labels apart when crossing is close to today
  const date = (d: number) => t(`${d}. ${monthLabel}`, `${d} ${monthLabel}`)

  const headline = now > target
    ? <>{t('Meja', 'The limit of')} <span className="num">{eur(target, 0)}</span> {t('je že presežena. Do konca meseca verjetno', 'is already passed. Likely by the end of the month:')} <span className="num" style={{ color: ALERT }}>≈ {eur(end.mid, 0)}</span>.</>
    : cross !== null
      ? <>{t('Po tem tempu prestopiš mejo', 'At this pace you pass the limit of')} <span className="num">{eur(target, 0)}</span> {t('okoli', 'around')} <span className="num" style={{ color: ALERT }}>{date(cross)}</span></>
      : <>{t('Po tem tempu ostaneš pod mejo', 'At this pace you stay under the limit of')} <span className="num">{eur(target, 0)}</span>{overChance >= 10 && <>{t(', a v ', ', but in ')}<span className="num">{t(`${overChance} %`, `${overChance}%`)}</span> {t('primerov jo prestopiš', 'of cases you pass it')}</>}.</>

  const ticks = [1, 8, 15, 22, f.days_in_month].filter(d => W > 520 || d === 1 || d === f.days_in_month)
  return <section className="card mt-6" aria-labelledby="forecast-title"><figure ref={ref}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="forecast-title">{t('Napoved meseca', 'Month forecast')}</h2>
      {f.explain && <button className="btn" aria-expanded={how} aria-controls="forecast-how" onClick={() => setHow(!how)}>{how ? t('Skrij izračun', 'Hide the math') : t('Kako je izračunano?', 'How is this calculated?')}</button>}
    </div>
    <p className="text-[17px] mt-3">{headline}</p>
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block mt-4" role="img"
      aria-label={t(`Do danes ${eur(now, 0)}. Najverjetneje ${eur(end.mid, 0)} do konca meseca, verjetno med ${eur(end.lo, 0)} in ${eur(end.hi, 0)}. Meja ${eur(target, 0)}.`, `${eur(now, 0)} so far. Most likely ${eur(end.mid, 0)} by the end of the month, probably between ${eur(end.lo, 0)} and ${eur(end.hi, 0)}. Limit ${eur(target, 0)}.`)}>
      <polygon points={band} fill={CYAN} opacity={.2} />
      <polyline points={line(s.map(p => ({ day: p.day, value: p.mid })))} fill="none" stroke={TEXT} strokeWidth={2} strokeDasharray="4 4" />
      <polyline points={line([{ day: 0, value: 0 }, ...actual])} fill="none" stroke={CYAN} strokeWidth={3} strokeLinejoin="round" />
      <line x1={L} x2={x(f.days_in_month)} y1={y(target)} y2={y(target)} stroke={YELLOW} strokeWidth={2} strokeDasharray="6 4" />
      <text x={L} y={y(target) - 7} fill={YELLOW} fontSize={13} fontWeight={600}>{t('meja', 'limit')} {eur(target, 0)}</text>
      {cross !== null && <>
        <rect x={x(cross) - 4} y={y(target) - 4} width={8} height={8} fill={ALERT} />
        <text x={x(cross) + 8} y={crossBelow ? y(target) + 18 : y(target) - 8} fill={ALERT} fontSize={13} fontWeight={600}>{date(cross)}</text>
      </>}
      <circle cx={x(today)} cy={y(now)} r={4} fill={CYAN} />
      <text x={x(today) + 7} y={Math.min(y(now) + 17, H - B - 2)} fill={CYAN} fontSize={13} fontWeight={600}>{t('danes', 'today')} {eur(now, 0)}</text>
      <text x={x(f.days_in_month) + 8} y={y(end.mid) + 4} fill={TEXT} fontSize={14} fontWeight={700}>≈ {eur(end.mid, 0)}</text>
      <text x={x(f.days_in_month) + 8} y={y(end.mid) + 20} fill={SOFT} fontSize={12}>{eur(end.lo, 0).replace('€', '')}–{eur(end.hi, 0).replace('€', '')}</text>
      {ticks.map(d => <text key={d} x={x(d)} y={H - 4} fill={SOFT} fontSize={12} textAnchor={d === 1 ? 'start' : d === f.days_in_month ? 'end' : 'middle'}>{d === 1 ? date(1) : t(`${d}.`, `${d}`)}</text>)}
    </svg>
    <figcaption className="mt-2 text-[13px] text-text-secondary">{t('Črtkano: najverjetnejša pot · pas: verjetno območje. Iz tvojih zadnjih', 'Dashed: most likely path · band: likely range. From your last')} <span className="num">{f.history_days}</span> {t('dni.', 'days.')}</figcaption>
  </figure>
    {how && f.explain && <div id="forecast-how"><ForecastHow f={f} shift={shift} /></div>}
  </section>
}
