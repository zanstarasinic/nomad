import { useEffect, useState } from 'react'
import { State, Title } from '../components/ui'
import { eur, simulate } from '../lib/api'
import { useData } from '../lib/useData'
import { catLabel, t } from '../lib/i18n'

export default function Simulator() {
  const [cuts, setCuts] = useState<Record<string, number>>({})
  const [sent, setSent] = useState<Record<string, number>>({})
  useEffect(() => { const t = setTimeout(() => setSent(cuts), 150); return () => clearTimeout(t) }, [cuts])
  const { data, error, reload } = useData(() => simulate(sent), JSON.stringify(sent))
  return <main className="page">
    <Title name="Simulator">{Object.keys(cuts).length > 0 && <button className="btn" onClick={() => setCuts({})}>{t('Ponastavi', 'Reset')}</button>}</Title>
    {error || !data ? <State error={error} retry={reload} /> : <div className="max-w-[760px] space-y-5">
      <section aria-live="polite" className="on-sky">
        <p className="px num text-[32px] sm:text-[44px] leading-none text-[#FFD23F] [text-shadow:4px_4px_0_#7A2A52]">{eur(data.twelve_month_saved, 0)}</p>
        <p className="soft text-[17px] mt-3">{t('prihranek v enem letu', 'saved in a year')} · <span className="num">{eur(data.monthly_saved, 0)}</span> {t('na mesec', 'a month')}</p>
      </section>
      <section className="card space-y-4 sm:space-y-5">
        <p className="text-[13px] text-text-secondary">{t('Premakni drsnik, koliko bi na teden porabil manj. Desno je, koliko zdaj porabiš na teden.', 'Move a slider to how much less you would spend a week. On the right is what you spend a week now.')}</p>
        {Object.entries(data.baseline_weekly).sort((a, b) => b[1] - a[1]).map(([c, v]) => <label key={c} className="block">
          <div className="flex justify-between items-baseline gap-3 mb-1 text-[15px]"><span className="min-w-0 truncate">{catLabel(c)}</span><span className="num whitespace-nowrap">{(cuts[c] ?? 0) > 0 ? <span className="text-[#3DFF7A]">−{eur(cuts[c])}</span> : null}<span className="text-text-secondary">{(cuts[c] ?? 0) > 0 ? ' / ' : ''}{eur(v)}</span></span></div>
          <input type="range" className="w-full accent-[#2CE8F5]" min={0} max={Math.floor(v * 100) / 100} step="any" value={cuts[c] ?? 0} aria-label={catLabel(c)}
            onChange={e => setCuts({ ...cuts, [c]: Math.round(+e.target.value * 100) / 100 })} /></label>)}
        {!Object.keys(data.baseline_weekly).length && <p className="label">{t('V zadnjih 90 dneh ni porabe.', 'No spending in the last 90 days.')}</p>}
      </section>
    </div>}
  </main>
}
