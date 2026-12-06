import { useState } from 'react'
import { Days, State, Title } from '../components/ui'
import WidgetErrorBoundary from '../components/WidgetErrorBoundary'
import { eur, getMining, getPatterns, type Mining } from '../lib/api'
import { useData } from '../lib/useData'
import { catLabel, locale, plural, t } from '../lib/i18n'

const EN_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const dayName = (d: string) => { const i = EN_DAYS.indexOf(d); return i < 0 ? d : t('Ponedeljek Torek Sreda Četrtek Petek Sobota Nedelja', 'Monday Tuesday Wednesday Thursday Friday Saturday Sunday').split(' ')[i] }

export default function Patterns() {
  const [days, setDays] = useState(90)
  const { data, error, reload } = useData(() => getPatterns(days), String(days))
  const mining = useData(getMining, 'mining')
  const rows = (data?.category_comparison ?? []).filter(r => r.current > 0 || r.monthly_average > 0).slice(0, 8)
  const max = Math.max(...rows.map(r => Math.max(r.current, r.monthly_average)), 1)
  const week = data?.by_weekday ?? []
  const top = Math.max(...week.map(d => d.average_spend), 1)
  return <main className="page">
    <Title name={t('Vzorci', 'Patterns')} />
    {error || !data ? <State error={error} retry={reload} /> : <div className="grid gap-5 lg:grid-cols-2 items-start">
      <section className="card" aria-labelledby="cmp">
        <h2 id="cmp" className="text-[17px] font-semibold">{t('Ta mesec proti povprečju', 'This month vs. average')}</h2>
        <p className="text-[13px] text-text-secondary mt-1">{t('Črta je tvoj povprečen mesec v zadnjih 90 dneh.', 'The line is your average month over the last 90 days.')}</p>
        <ul className="mt-5 space-y-4">
          {rows.map(r => { const over = r.current > r.monthly_average
            return <li key={r.category} aria-label={`${catLabel(r.category)}: ${t('ta mesec', 'this month')} ${eur(r.current, 0)}, ${t('povprečje', 'average')} ${eur(r.monthly_average, 0)}`}>
              <div className="flex justify-between gap-3 text-[15px]"><span className="truncate">{catLabel(r.category)}</span>
                <span className="num whitespace-nowrap">{eur(r.current, 0)} <span className="text-text-secondary">/ {eur(r.monthly_average, 0)}</span></span></div>
              <div className="relative mt-2 h-1.5 rounded-full bg-[#221E5C]">
                <div className="rise absolute inset-y-0 left-0 rounded-full origin-left" style={{ width: `${r.current / max * 100}%`, minWidth: r.current > 0 ? 4 : 0, background: over ? '#FF8A1F' : '#2CE8F5' }} />
                {r.monthly_average > 0 && <div className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-[#F4F1E8]" style={{ left: `${r.monthly_average / max * 100}%` }} />}
              </div>
            </li> })}
          {!rows.length && <li className="text-text-secondary">{t('Ni podatkov za primerjavo.', 'No data to compare yet.')}</li>}
        </ul>
      </section>
      <section className="card" aria-labelledby="week">
        <div className="flex items-start justify-between gap-3">
          <div><h2 id="week" className="text-[17px] font-semibold">{t('Po dnevih v tednu', 'By day of the week')}</h2>
            <p className="text-[13px] text-text-secondary mt-1">{t('Povprečna poraba na dan, brez naročnin.', 'Average spending per day, without subscriptions.')}</p></div>
          <Days value={days} set={setDays} options={[30, 90, 180]} />
        </div>
        <ul className="mt-5 space-y-4">
          {week.map(d => <li key={d.weekday}>
            <div className="flex justify-between gap-3 text-[15px]"><span>{dayName(d.weekday)}</span><span className="num">{eur(d.average_spend, 0)}</span></div>
            <div className="mt-2 h-1.5 rounded-full bg-[#221E5C]"><div className="rise h-full rounded-full origin-left" style={{ width: `${d.average_spend / top * 100}%`, minWidth: 4, background: d.average_spend === top ? '#2CE8F5' : '#1D6F86' }} /></div>
          </li>)}
        </ul>
      </section>
      {mining.data && <WidgetErrorBoundary className="lg:col-span-2"><DayTypes m={mining.data} /></WidgetErrorBoundary>}
      {mining.data && <WidgetErrorBoundary className="lg:col-span-2"><Chains m={mining.data} /></WidgetErrorBoundary>}
    </div>}
  </main>
}

const nDays = (n: number) => plural(n, ['dan', 'dneva', 'dnevi', 'dni'], ['day', 'days'])
const comma = (n: number) => n.toLocaleString(locale(), { maximumFractionDigits: 1 })

/** Every day since both accounts have data, grouped into three kinds by spend, purchases, weekend and evening buys. */
function DayTypes({ m }: { m: Mining }) {
  const { archetypes: a, current_month_days: now, days_total: total } = m.day_clusters
  const max = Math.max(...a.flatMap(x => [x.current_month_days, x.expected_so_far]), 1)
  return <section className="card lg:col-span-2" aria-labelledby="types">
    <h2 id="types" className="text-[17px] font-semibold">{t('Arhetipi dni', 'Kinds of days')} <span className="text-text-secondary font-normal text-[14px]">({t('ta mesec proti povprečju', 'this month vs. average')})</span></h2>
    <p className="text-[13px] text-text-secondary mt-1">{total ? <>{t('Tvojih', 'I sorted your')} <span className="num">{total}</span> {t('dni sem razvrstil v tri vrste glede na porabo, število nakupov, vikend in večerne nakupe. Ta mesec je minilo', 'days into three kinds by spending, number of purchases, weekend and evening buys. This month has had')} <span className="num">{now}</span> {nDays(now)}{t('.', ' so far.')}</> : t('Premalo podatkov za razvrstitev dni.', 'Not enough data to sort the days.')}</p>
    {a.length > 0 && <ul className="mt-5 grid gap-4 sm:grid-cols-3">{a.map(x => <li key={x.label} className="bg-[#0B0A1F] p-4 shadow-[inset_0_0_0_2px_#221E5C]">
      <p className="flex items-center gap-2 text-[15px] font-semibold"><span className="w-3 h-3 shrink-0" style={{ background: x.color }} />{x.label}</p>
      <p className="mt-3 flex items-baseline gap-2"><span className="px num text-[22px]" style={{ color: x.color }}>{x.current_month_days}</span><span className="text-[14px] text-text-secondary">{nDays(x.current_month_days)} {t('ta mesec', 'this month')}</span></p>
      <div className="mt-3 space-y-1.5" role="img" aria-label={t(`Ta mesec ${x.current_month_days}, običajno do danes ${comma(x.expected_so_far)}`, `This month ${x.current_month_days}, usually by today ${comma(x.expected_so_far)}`)}>
        <div className="h-2.5 bg-[#221E5C]"><div className="h-full" style={{ width: `${x.current_month_days / max * 100}%`, background: x.color }} /></div>
        <div className="h-2.5 bg-[#221E5C]"><div className="h-full opacity-40" style={{ width: `${x.expected_so_far / max * 100}%`, background: x.color }} /></div>
      </div>
      <p className="text-[13px] text-text-secondary mt-1.5">{t('zgoraj ta mesec · spodaj običajno do danes', 'top: this month · bottom: usual by today')} (<span className="num">{comma(x.expected_so_far)}</span>)</p>
      <p className="mt-3 text-[14px]">{t('Povprečno', 'On average')} <span className="num">{eur(x.avg_spend, 0)}</span> {t('na dan', 'a day')}, <span className="num">{comma(x.avg_tx_count)}</span> {t('nakupov · običajno', 'purchases · usually')} <span className="num">{comma(x.historical_monthly_avg_days)}</span> {t('dni na mesec', 'days a month')}</p>
    </li>)}</ul>}
  </section>
}

/** "CAT:Hrana zunaj" -> "Hrana zunaj" (or its English label); day, time and size tags are translated too. */
const tag = (raw: string) => {
  const [kind, value] = [raw.slice(0, raw.indexOf(':')), raw.slice(raw.indexOf(':') + 1)]
  if (kind === 'CAT') return catLabel(value)
  if (kind === 'DAY') { const i = 'Ponedeljek Torek Sreda Četrtek Petek Sobota Nedelja'.split(' ').indexOf(value); return i < 0 ? value : dayName(EN_DAYS[i]) }
  if (kind === 'TIME') return t('Večerni nakup', 'Evening purchase')
  if (kind === 'SIZE') return t('Večji nakup', 'Bigger purchase')
  return value
}

/** Ordered chains: after A, B tends to follow within 48 hours more often than usual. */
function Chains({ m }: { m: Mining }) {
  const rules = m.sequential_patterns
  return <section className="card lg:col-span-2" aria-labelledby="chains">
    <h2 id="chains" className="text-[17px] font-semibold">{t('Zaporedni vedenjski vzorci', 'Behaviour chains')} <span className="text-text-secondary font-normal text-[14px]">({t('48-urno okno', '48-hour window')})</span></h2>
    <p className="text-[13px] text-text-secondary mt-1">{t('Kaj pogosto sledi čemu. Upoštevam le vzorce, ki so se zgodili vsaj 5-krat in so vsaj 1,8× pogostejši od običajnega.', 'What often follows what. Only patterns that happened at least 5 times and are at least 1.8× more frequent than usual.')}</p>
    {!rules.length ? <p className="mt-5 text-text-secondary">{t('Ni dovolj ponavljajočih se zaporedij.', 'Not enough repeating sequences yet.')}</p>
      : <ul className="mt-5 divide-y divide-[#221E5C]">{rules.map(r => <li key={r.antecedent + r.consequent} className="py-4 first:pt-0 last:pb-0">
        <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
          <span>{tag(r.antecedent)}</span><span className="text-[#2CE8F5]">▸</span><span>{tag(r.consequent)}</span>
          <span className="ml-auto flex gap-2">
            <span className="num text-[13px] px-2 py-0.5 text-[#2CE8F5] shadow-[inset_0_0_0_2px_currentColor]" title={t(`${r.support} od ${r.antecedent_count} primerov`, `${r.support} of ${r.antecedent_count} cases`)}>{Math.round(r.confidence * 100)}{t(' %', '%')}</span>
            <span className="num text-[13px] px-2 py-0.5 text-[#FFD23F] shadow-[inset_0_0_0_2px_currentColor]" title={t('Kolikokrat pogosteje kot sicer', 'How many times more often than otherwise')}>{comma(r.lift)}×</span>
          </span>
        </p>
        <p className="mt-1.5 text-[14px] text-text-secondary">{r.summary} <span className="num">({r.support} {t('od', 'of')} {r.antecedent_count})</span></p>
      </li>)}</ul>}
  </section>
}
