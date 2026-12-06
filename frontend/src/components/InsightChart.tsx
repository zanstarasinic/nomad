import { locale, t } from '../lib/i18n'
import { eur, type InsightChart as Chart } from '../lib/api'

const ALERT = '#FF8A1F'

/** Small pixel chart that shows the evidence behind one anomaly. */
export default function InsightChart({ chart }: { chart: Chart }) {
  if (chart.type === 'strip') {
    const max = Math.max(chart.value, chart.upper, ...chart.points.map(p => p.amount), 1) * 1.08
    const x = (v: number) => `${v / max * 100}%`
    return <figure className="mt-1" aria-label={t(`Prejšnji nakupi: običajno ${eur(chart.q1)} do ${eur(chart.q3)}, ta nakup ${eur(chart.value)}`, `Earlier purchases: usually ${eur(chart.q1)} to ${eur(chart.q3)}, this purchase ${eur(chart.value)}`)}>
      <div className="relative h-14">
        <span className="absolute top-1/2 left-0 right-0 h-[2px] -mt-px bg-[#2C2870]" />
        <span className="absolute top-3 bottom-3 bg-[#221E5C] shadow-[inset_0_0_0_2px_#4B45A8]" style={{ left: x(chart.q1), width: `calc(${x(chart.q3)} - ${x(chart.q1)})` }} title={`${t('Običajno', 'Usually')} ${eur(chart.q1)}–${eur(chart.q3)}`} />
        <span className="absolute top-2 bottom-2 w-[3px] -ml-px bg-[#F4F1E8]" style={{ left: x(chart.median) }} title={`${t('Srednja vrednost', 'Median')} ${eur(chart.median)}`} />
        <span className="absolute top-0 bottom-0 border-l-2 border-dotted border-[#FFD23F]" style={{ left: x(chart.upper) }} title={`${t('Meja opozorila', 'Alert line')} ${eur(chart.upper)}`} />
        {chart.points.map((p, i) => <span key={i} className="absolute top-1/2 w-[6px] h-[6px] -mt-[3px] -ml-[3px] bg-[#2CE8F5] opacity-80" style={{ left: x(p.amount) }} title={`${p.date}: ${eur(p.amount)}`} />)}
        <span className="absolute top-1/2 w-3.5 h-3.5 -mt-[7px] -ml-[7px] shadow-[0_0_0_2px_#0B0A1F]" style={{ left: x(chart.value), background: ALERT }} />
        <span className="num absolute -top-1 -translate-x-1/2 text-[13px] whitespace-nowrap" style={{ left: `min(max(${x(chart.value)}, 24px), calc(100% - 24px))`, color: ALERT }}>{eur(chart.value, 0)}</span>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-text-secondary">
        <span className="flex items-center gap-2"><span className="w-[6px] h-[6px] bg-[#2CE8F5]" />{t('prejšnji nakupi', 'earlier purchases')}</span>
        <span className="flex items-center gap-2"><span className="w-4 h-3 bg-[#221E5C] shadow-[inset_0_0_0_2px_#4B45A8]" />{t('običajno', 'usual')}</span>
        <span className="flex items-center gap-2"><span className="w-[3px] h-3 bg-[#F4F1E8]" />{t('srednja vrednost', 'median')}</span>
        <span className="flex items-center gap-2"><span className="h-3 border-l-2 border-dotted border-[#FFD23F]" />{t('meja opozorila', 'alert line')}</span>
        <span className="flex items-center gap-2"><span className="w-3 h-3" style={{ background: ALERT }} />{t('ta nakup', 'this purchase')}</span>
      </figcaption>
    </figure>
  }
  if (chart.type === 'weeks') {
    const max = Math.max(...chart.weeks.map(w => w.count), 1)
    const short = (iso: string) => new Date(iso + 'T12:00').toLocaleDateString(locale(), { day: 'numeric', month: 'numeric' })
    return <figure aria-label={`${t('Nakupi po tednih', 'Purchases per week')}: ${chart.weeks.map(w => `${short(w.start)} ${w.count}`).join(', ')}`}>
      <div className="flex items-end gap-1.5 h-24">
        {chart.weeks.map(w => { const now = w.start === chart.current
          return <div key={w.start} className="flex-1 h-full flex flex-col justify-end items-center gap-1" title={t(`Teden od ${short(w.start)}: ${w.count} nakupov, ${eur(w.total, 0)}`, `Week of ${short(w.start)}: ${w.count} purchases, ${eur(w.total, 0)}`)}>
            <span className={`num text-[11px] ${now ? '' : 'text-text-secondary'}`} style={now ? { color: ALERT } : undefined}>{w.count}</span>
            <span className="blocks-y w-full" style={{ height: Math.max(w.count / max * 72, w.count ? 6 : 2), color: now ? ALERT : '#2CE8F5', opacity: now ? 1 : .7 }} />
          </div> })}
      </div>
      <figcaption className="flex justify-between mt-2 text-[12px] text-text-secondary"><span>{short(chart.weeks[0].start)}</span><span style={{ color: ALERT }}>{t('ta teden', 'this week')}</span></figcaption>
    </figure>
  }
  const max = Math.max(chart.usual, chart.value, 1)
  return <figure className="space-y-3" aria-label={`${chart.usual_label} ${eur(chart.usual)}, ${t('ta nakup', 'this purchase')} ${eur(chart.value)}`}>
    {[{ label: chart.usual_label, v: chart.usual, c: '#2CE8F5' }, { label: t('ta nakup', 'this purchase'), v: chart.value, c: ALERT }].map(r => <div key={r.label}>
      <div className="flex justify-between text-[14px] mb-1.5"><span className="text-text-secondary">{r.label}</span><span className="num" style={{ color: r.c }}>{eur(r.v)}</span></div>
      <div className="h-3 bg-[#0B0A1F]"><div className="rise blocks-x h-full origin-left" style={{ width: `${Math.max(r.v / max * 100, 3)}%`, color: r.c }} /></div>
    </div>)}
  </figure>
}
