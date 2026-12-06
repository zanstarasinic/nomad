import { catLabel, locale, t } from '../lib/i18n'
import { eur, type Drift } from '../lib/api'
import { TrendingUp } from '../lib/icons'

const ALERT = '#FF8A1F'
const date = (iso: string) => new Date(iso + 'T12:00').toLocaleDateString(locale(), { day: 'numeric', month: 'numeric' })

/** Slow creep: categories where the last 4 weeks are reliably higher than the weeks before. */
export default function DriftList({ items, min, since, open }: { items: Drift[]; min: number; since: string | null; open: (category: string) => void }) {
  return <section className="card" aria-labelledby="drift-title">
    <h2 id="drift-title">{t('Tiho lezenje stroškov', 'Quiet cost creep')} <span className="num text-text-secondary text-[14px] font-normal">(+{eur(min, 0)}/{t('mesec', 'month')})</span></h2>
    <p className="text-[14px] text-text-secondary mt-2">{t('Kategorije, kjer zadnje 4 tedne zapravljaš opazno več kot prej', 'Categories where you spent noticeably more over the last 4 weeks than before')}{since ? <> ({t('od', 'since')} <span className="num">{date(since)}</span>)</> : null}. {t('Posamezni nakupi niso nenavadni, skupaj pa se poznajo.', 'No single purchase is unusual, but together they add up.')}</p>
    {!items.length ? <p className="mt-5 flex items-center gap-3 text-[16px]"><span className="text-[#3DFF7A]">●</span>{t(`Ni zaznanega lezenja stroškov nad +${eur(min, 0)}/mesec.`, `No cost creep above +${eur(min, 0)}/month.`)}</p>
      : <ul className="mt-5 space-y-5">{items.map(d => { const weeks = [...d.baseline_weeks, ...d.recent_weeks], max = Math.max(...weeks, 1)
        return <li key={d.category} className="bg-[#0B0A1F] p-4 sm:p-5 shadow-[inset_0_0_0_2px_#221E5C]">
          <div className="flex flex-wrap items-center gap-3">
            <TrendingUp size={20} style={{ color: ALERT }} />
            <span className="text-[17px] font-semibold mr-auto">{catLabel(d.category)}</span>
            <span className="num text-[14px] px-2 py-0.5 shadow-[inset_0_0_0_2px_currentColor]" style={{ color: ALERT }}>+{eur(d.monthly_delta_eur, 0)}/{t('mesec', 'month')}</span>
          </div>
          <p className="mt-3 text-[15px]">{t('Prej povprečno', 'Before, on average')} <span className="num">{eur(d.baseline_monthly_avg, 0)}</span> {t('na mesec, zadnje 4 tedne', 'a month; last 4 weeks')} <span className="num" style={{ color: ALERT }}>{eur(d.recent_monthly_avg, 0)}</span>{d.pct_increase != null && <> (<span className="num">+{Math.round(d.pct_increase)}{t(' %', '%')}</span>)</>}.</p>
          <div className="mt-4 flex items-end gap-1 h-14" role="img" aria-label={t(`Poraba po tednih: ${weeks.map(v => eur(v, 0)).join(', ')}; zadnji 4 tedni so označeni.`, `Spending per week: ${weeks.map(v => eur(v, 0)).join(', ')}; the last 4 weeks are highlighted.`)}>
            {weeks.map((v, i) => { const recent = i >= d.baseline_weeks.length
              return <span key={i} className="flex-1 blocks-y" title={`${recent ? t('Zadnji tedni', 'Recent weeks') : t('Prej', 'Before')}: ${eur(v, 0)}`} style={{ height: Math.max(v / max * 56, v ? 4 : 2), color: recent ? ALERT : '#2CE8F5', opacity: recent ? 1 : .55 }} /> })}
          </div>
          <div className="mt-1.5 flex justify-between text-[12px] text-text-secondary"><span>{t('tedni prej', 'weeks before')}</span><span style={{ color: ALERT }}>{t('zadnji 4 tedni', 'last 4 weeks')}</span></div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-[13px] text-text-secondary mr-auto">{t('Ni naključje: verjetnost, da bi bila razlika tako velika po naključju, je', 'Not chance: the probability of a difference this big happening by chance is')} <span className="num">{(d.p_value * 100).toLocaleString(locale(), { maximumFractionDigits: 1 })}{t(' %', '%')}</span>.</p>
            <button className="btn" onClick={() => open(d.category)}>{t('Odpri nakupe', 'Open purchases')}</button>
          </div>
        </li> })}</ul>}
  </section>
}
