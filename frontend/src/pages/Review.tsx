import { useEffect, useRef, useState, type ReactNode } from 'react'
import WidgetErrorBoundary from '../components/WidgetErrorBoundary'
import { Monogram, State, Tile, Title } from '../components/ui'
import { eur, getReview, type Review as R, type ReviewStat } from '../lib/api'
import { lookOf } from '../lib/categoryLook'
import { catLabel, lang, plural, t } from '../lib/i18n'
import {
  AlertTriangle, Banknote, Calendar2, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Coins, Crown, Fire, Flag, Heart, Hourglass, Receipt, Repeat,
  ShoppingBag, Star, Store, TrendingUp, Trophy, Wallet,
} from '../lib/icons'
import { useData } from '../lib/useData'

const DESK = '(min-width: 768px) and (min-height: 540px)'
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const ICON: Record<string, typeof Coins> = {
  spent: Coins, income: Banknote, net: Star, per_month: Calendar2, categories: ShoppingBag, change: TrendingUp, merchant_money: Store, merchant_visits: Heart,
  biggest: Receipt, day: Fire, streak: Hourglass, weekday: CalendarDays, hour: Clock, subscriptions: Repeat, best_month: Trophy, worst_month: AlertTriangle,
  within: Check, budgets: Wallet, goals: Flag,
}
const tone = (s: ReviewStat) => s.key === 'net' ? (s.value >= 0 ? '#3DFF7A' : '#FF3DA8') : s.key === 'worst_month' ? '#FF3DA8' : s.key === 'best_month' || s.key === 'within' || s.key === 'goals' ? '#3DFF7A'
  : s.key === 'income' ? '#3DFF7A' : s.key === 'subscriptions' ? '#B98CFF' : '#2CE8F5'

function useDesk() {
  const [desk, setDesk] = useState(() => matchMedia(DESK).matches)
  useEffect(() => { const m = matchMedia(DESK), f = () => setDesk(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  return desk
}

/** Once the element is on screen (data-on 0 → 1): starts the rise-in and the count-up. */
function useSeen<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) { setOn(true); return }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect() } }, { threshold: 0.35 })
    io.observe(el); return () => io.disconnect()
  }, [])
  return [ref, on] as const
}

/** Arcade score counter: rolls up to `value` in ~0.9 s (ease-out), at once under reduced motion. */
function useCount(value: number, on: boolean) {
  const [x, setX] = useState(() => calm() ? value : 0)
  useEffect(() => {
    if (!on) return
    if (calm()) { setX(value); return }
    let f = 0; const t0 = performance.now()
    const step = (now: number) => { const p = Math.min((now - t0) / 900, 1); setX(value * (1 - (1 - p) ** 3)); if (p < 1) f = requestAnimationFrame(step) }
    f = requestAnimationFrame(step); return () => cancelAnimationFrame(f)
  }, [value, on])
  return x
}

const fmt = (s: ReviewStat, x: number) => s.unit === 'eur' ? eur(Math.round(x), 0) : s.unit === 'hour' ? `${Math.round(x)}${lang() === 'en' ? ':00' : '.00'}`
  : s.unit === 'count' && s.of ? `${Math.round(x)}/${s.of}` : String(Math.round(x))

function Figure({ s, on, big }: { s: ReviewStat; on: boolean; big: boolean }) {
  const x = useCount(s.value, on)
  return <p className={`px num leading-none text-[#FFD23F] [text-shadow:4px_4px_0_#050414] ${big ? 'text-[36px]' : 'text-[24px] xl:text-[28px]'}`}
    aria-label={fmt(s, s.value)}>
    <span aria-hidden="true">{fmt(s, x)}</span>
    {s.unit === 'days' && <span aria-hidden="true" className={`${big ? 'text-[14px]' : 'text-[11px]'} text-text-secondary [text-shadow:none] ml-2`}>{plural(s.value, ['dan', 'dneva', 'dnevi', 'dni'], ['day', 'days'])}</span>}
  </p>
}

/** Small pixel visual under a stat: category bars, month blocks, the day's hours, the week. */
function Extra({ s }: { s: ReviewStat }) {
  const c = tone(s)
  if (s.key === 'categories' && s.items) {
    const top = s.items[0].total
    return <ul className="space-y-2.5 w-full">{s.items.map(i => { const look = lookOf(i.category); return <li key={i.category} className="flex items-center gap-3">
      <Tile look={look} size={28} />
      <span className="min-w-0 flex-1"><span className="flex justify-between gap-2 text-[14px]"><span className="truncate">{catLabel(i.category)}</span><span className="num text-text-secondary">{Math.round(i.pct)}{lang() === 'en' ? '%' : ' %'}</span></span>
        <span className="block h-2 mt-1 blocks-x rise origin-left" style={{ width: `${i.total / top * 100}%`, color: look.color }} /></span>
    </li> })}</ul>
  }
  if ((s.key === 'within' || s.key === 'budgets') && s.of) return <div className="flex flex-wrap gap-1.5" aria-hidden="true">
    {Array.from({ length: Math.min(s.of, 60) }, (_, i) => <span key={i} className="w-4 h-4" style={i < s.value ? { background: c } : { boxShadow: 'inset 0 0 0 2px #4B45A8' }} />)}</div>
  if (s.key === 'streak') return <div className="flex flex-wrap gap-1 max-w-[260px]" aria-hidden="true">
    {Array.from({ length: Math.min(s.value, 60) }, (_, i) => <span key={i} className="w-3 h-3 bg-[#2CE8F5]" />)}</div>
  if (s.key === 'hour') return <div className="w-full max-w-[320px]" aria-hidden="true">
    <div className="flex gap-[2px] h-5">{Array.from({ length: 24 }, (_, h) => <span key={h} className="flex-1" style={{ background: h === s.value ? '#FFD23F' : '#221E5C' }} />)}</div>
    <div className="flex justify-between text-[11px] text-text-secondary mt-1 num"><span>0</span><span>12</span><span>23</span></div></div>
  if (s.key === 'weekday' && s.weekday !== undefined) {
    const d = lang() === 'en' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['P', 'T', 'S', 'Č', 'P', 'S', 'N']
    return <div className="flex gap-1.5" aria-hidden="true">{d.map((x, i) => <span key={i} className={`w-8 h-8 grid place-items-center num text-[14px] ${i === s.weekday ? 'bg-[#FFD23F] text-[#0B0A1F]' : 'text-text-secondary shadow-[inset_0_0_0_2px_#2C2870]'}`}>{x}</span>)}</div>
  }
  if (s.key === 'net' && s.rate != null && s.value > 0) {
    const n = Math.max(1, Math.round(Math.min(s.rate, 100) / 5))
    return <div className="flex gap-[3px] h-4 w-full max-w-[320px]" aria-hidden="true">{Array.from({ length: 20 }, (_, i) => <span key={i} className="flex-1" style={{ background: i < n ? c : '#221E5C' }} />)}</div>
  }
  if (s.key === 'change' && s.before !== undefined) return <p className="num text-[15px] text-text-secondary">{eur(s.before, 0)} <span className="text-[#2CE8F5]">→</span> <span className="text-text-primary">{eur(s.before + s.value, 0)}</span></p>
  if (s.key === 'subscriptions' && s.rises?.length) return <ul className="text-[14px] space-y-1">{s.rises.map(r => <li key={r.merchant + r.date} className="flex gap-2">
    <TrendingUp size={16} className="text-[#FF8A1F] mt-0.5" /><span>{r.merchant} <span className="num text-text-secondary">{eur(r.from)} → </span><span className="num">{eur(r.to)}</span></span></li>)}</ul>
  return null
}

const showsName = (s: ReviewStat) => s.name && s.key !== 'categories'

function Stat({ s, big }: { s: ReviewStat; big: boolean }) {
  const [ref, on] = useSeen<HTMLDivElement>()
  const Icon = ICON[s.key] ?? Star, c = tone(s)
  const merchant = ['merchant_money', 'merchant_visits', 'biggest'].includes(s.key)
  return <div ref={ref} data-on={on ? 1 : 0} className={`flex flex-col ${big ? 'items-start gap-5' : 'gap-4 h-full'}`}>
    <div className="rv flex items-center gap-3" style={{ '--i': 0 } as React.CSSProperties}>
      <span className="grid place-items-center w-9 h-9 shrink-0" style={{ color: c, background: `${c}22`, boxShadow: `inset 0 0 0 2px ${c}66` }}><Icon size={20} /></span>
      <h2 className={`px uppercase leading-relaxed ${big ? 'text-[11px]' : 'text-[10px]'}`} style={{ color: c }}>{s.label}</h2>
    </div>
    <div className="rv" style={{ '--i': 1 } as React.CSSProperties}><Figure s={s} on={on} big={big} /></div>
    {showsName(s) && <p className={`rv flex items-center gap-3 font-semibold ${big ? 'text-[22px]' : 'text-[17px]'}`} style={{ '--i': 2 } as React.CSSProperties}>
      {merchant && <Monogram name={s.name!} size={big ? 36 : 28} />}<span className="min-w-0 break-words">{s.name}</span></p>}
    <p className={`rv text-text-secondary ${big ? 'text-[17px] leading-snug max-w-[34ch]' : 'text-[14px] leading-snug'}`} style={{ '--i': 3 } as React.CSSProperties}>{s.caption}</p>
    <div className={`rv w-full ${big || s.key === 'categories' ? '' : 'mt-auto'}`} style={{ '--i': 4 } as React.CSSProperties}><Extra s={s} /></div>
  </div>
}

function YearSwitch({ data, setYear }: { data: R; setYear: (y: number) => void }) {
  if (data.years.length < 2) return null
  const i = data.years.indexOf(data.year)
  const older = data.years[i + 1] ?? (i < 0 ? data.years.find(y => y < data.year) : undefined), newer = i > 0 ? data.years[i - 1] : undefined
  const b = 'grid place-items-center w-11 h-11 desk:w-10 desk:h-10 text-[#2CE8F5] hover:bg-[#221E5C] disabled:opacity-25'
  return <div className="flex items-center gap-1">
    <button aria-label={t('Prejšnje leto', 'Previous year')} className={b} disabled={older === undefined} onClick={() => older && setYear(older)}><ChevronLeft size={20} /></button>
    <span className="px text-[12px] min-w-[56px] text-center">{data.year}</span>
    <button aria-label={t('Naslednje leto', 'Next year')} className={b} disabled={newer === undefined} onClick={() => newer && setYear(newer)}><ChevronRight size={20} /></button>
  </div>
}

/** Final score screen: the rank, then a high-score table of the year. */
function Score({ data, big, again }: { data: R; big: boolean; again?: () => void }) {
  const [ref, on] = useSeen<HTMLElement>()
  const s = data.summary!, rank = data.rank
  const rows: [string, string, string?][] = [
    [t('Porabljeno', 'Spent'), eur(s.spent, 0)], [t('Prihodki', 'Income'), eur(s.income, 0)],
    [s.net >= 0 ? t('Prihranjeno', 'Saved') : t('Primanjkljaj', 'Shortfall'), eur(s.net, 0), s.net >= 0 ? '#3DFF7A' : '#FF3DA8'],
    [t('Nakupi', 'Purchases'), String(s.purchases)], [t('Kategorija', 'Category'), catLabel(s.top_category)],
    ...(s.top_merchant ? [[t('Najzvestejši', 'Most loyal'), s.top_merchant] as [string, string]] : []),
  ]
  return <section ref={ref} data-on={on ? 1 : 0} className={`frost w-full ${big ? '!p-6 h-[calc(100%-8px)]' : ''}`} aria-labelledby="score-title">
    <div className="rv flex items-center justify-between gap-3" style={{ '--i': 0 } as React.CSSProperties}>
      <h2 id="score-title">{t('Rezultat', 'Final score')} {data.year}</h2><Crown size={22} className="text-[#FFD23F]" />
    </div>
    {rank && <div className="rv mt-5" style={{ '--i': 1 } as React.CSSProperties}>
      <p className="text-[13px] text-text-secondary">{t('Tvoj rang', 'Your rank')}</p>
      <p className={`px text-[#FF3DA8] [text-shadow:3px_3px_0_#050414] leading-snug mt-2 ${big ? 'text-[20px]' : 'text-[18px] desk:text-[24px]'}`}>{rank.title}</p>
      <p className="text-[15px] text-text-secondary mt-2">{rank.why}</p>
    </div>}
    <dl className="rv mt-5 space-y-2.5" style={{ '--i': 2 } as React.CSSProperties}>{rows.map(([k, v, c]) => <div key={k} className="flex items-baseline gap-2 text-[15px]">
      <dt className="text-text-secondary shrink-0">{k}</dt><span aria-hidden="true" className="flex-1 border-b-2 border-dotted border-[#2C2870] translate-y-[-4px] min-w-[16px]" />
      <dd className="num truncate text-right" style={c ? { color: c } : undefined}>{v}</dd></div>)}</dl>
    {again && <div className="rv mt-6" style={{ '--i': 3 } as React.CSSProperties}><button className="btn go w-full" onClick={again}>{t('Še enkrat', 'Play again')}</button></div>}
  </section>
}

function Phone({ data, setYear }: { data: R; setYear: (y: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const n = data.stats.length + (data.summary ? 2 : 1)
  useEffect(() => { box.current?.scrollTo({ top: 0 }); setAt(0) }, [data.year])
  // nearest slide; a slide can be taller than the box (landscape phone), so go by offsets, not by page height
  const onScroll = () => { const el = box.current!, mid = el.scrollTop + el.clientHeight / 2; let i = 0
    Array.from(el.children as HTMLCollectionOf<HTMLElement>).forEach((c, k) => { if (c.offsetTop <= mid) i = k }); setAt(i) }
  const slide = (key: string, children: ReactNode) => <section key={key} className="min-h-full snap-start snap-always flex flex-col justify-center pl-6 pr-10 py-6">{children}</section>
  return <main className="relative z-[1] flex-1 min-w-0">
    <div ref={box} onScroll={onScroll} tabIndex={0} className="snap-y-full relative overflow-y-auto" style={{ height: 'calc(100dvh - 60px - env(safe-area-inset-bottom) - env(safe-area-inset-top))' }}
      aria-label={t('Leto v pregledu, podrsaj navzgor', 'Year in review, swipe up')}>
      {slide('intro', <Intro data={data} setYear={setYear} />)}
      {data.stats.map(s => slide(s.key, <WidgetErrorBoundary><Stat s={s} big /></WidgetErrorBoundary>))}
      {data.summary && slide('score', <Score data={data} big={false} again={() => box.current?.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' })} />)}
    </div>
    {n > 1 && <ol aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 flex flex-col gap-1.5">
      {Array.from({ length: n }, (_, i) => <li key={i} className={`w-1.5 transition-[transform,background-color] duration-200 ${i === at ? 'h-1.5 bg-[#FFD23F] scale-150' : 'h-1.5 bg-[#4B45A8]'}`} />)}</ol>}
  </main>
}

function Intro({ data, setYear }: { data: R; setYear: (y: number) => void }) {
  const [ref, on] = useSeen<HTMLDivElement>()
  return <div ref={ref} data-on={on ? 1 : 0} className="flex flex-col items-start gap-5">
    <p className="rv px text-[11px] text-[#2CE8F5] uppercase" style={{ '--i': 0 } as React.CSSProperties}>{t('Leto v pregledu', 'Year in review')}</p>
    <p className="rv px text-[64px] leading-none text-[#FFD23F] [text-shadow:6px_6px_0_#050414]" style={{ '--i': 1 } as React.CSSProperties}>{data.year}</p>
    <p className="rv text-[17px] text-text-secondary" style={{ '--i': 2 } as React.CSSProperties}>{data.coverage}</p>
    {!data.from ? null : data.stats.length ? <p className="rv text-[15px]" style={{ '--i': 3 } as React.CSSProperties}>{data.partial && data.months < 12 ? t(`Delno leto: vse številke veljajo za ${data.days} dni s podatki iz obeh bank.`, `Partial year: every figure covers the ${data.days} days with data from both banks.`) : t('Podrsaj navzgor za rezultate.', 'Swipe up for the results.')}</p>
      : <p className="rv text-[15px]" style={{ '--i': 3 } as React.CSSProperties}>{t('Za to leto še ni dovolj podatkov za pregled.', 'Not enough data for this year yet.')}</p>}
    <div className="rv -ml-3" style={{ '--i': 4 } as React.CSSProperties}><YearSwitch data={data} setYear={setYear} /></div>
    {data.stats.length > 0 && <p aria-hidden="true" className="rv blink px text-[10px] text-[#2CE8F5] mt-6" style={{ '--i': 5 } as React.CSSProperties}>▲ {t('PODRSAJ', 'SWIPE')}</p>}
  </div>
}

function Desk({ data, setYear }: { data: R; setYear: (y: number) => void }) {
  return <main className="page">
    <Title name={t('Leto v pregledu', 'Year in review')}><YearSwitch data={data} setYear={setYear} /></Title>
    <p className="text-[17px] text-text-secondary -mt-4">{data.year}{data.from ? ` · ${data.coverage}` : ''}{data.partial && data.stats.length > 0 && data.months < 12 ? t(' · delno leto', ' · partial year') : ''}</p>
    {!data.stats.length ? <p className="card text-text-secondary">{data.from ? t('Za to leto še ni dovolj podatkov za pregled.', 'Not enough data for this year yet.') : data.coverage}</p>
      : <div className="grid grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
        {data.summary && <div className="col-span-2 xl:col-span-1 xl:row-span-2"><WidgetErrorBoundary><Score data={data} big /></WidgetErrorBoundary></div>}
        {data.stats.map(s => <WidgetErrorBoundary key={s.key}><section className={`card ${s.key === 'categories' ? 'row-span-2' : ''}`}><Stat s={s} big={false} /></section></WidgetErrorBoundary>)}
      </div>}
  </main>
}

export default function Review() {
  const [year, setYear] = useState<number | undefined>()
  const { data, error, reload } = useData(() => getReview(year), String(year ?? ''))
  const desk = useDesk()
  if (error || !data) return <main className="page"><Title name={t('Leto v pregledu', 'Year in review')} /><State error={error} retry={reload} /></main>
  return desk ? <Desk data={data} setYear={setYear} /> : <Phone data={data} setYear={setYear} />
}
