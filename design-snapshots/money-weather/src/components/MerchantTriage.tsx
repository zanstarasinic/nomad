import { useState } from 'react'
import { bulkAssign, CATEGORIES, eur, getGroups } from '../lib/api'
import { useData } from '../lib/useData'
import { State } from './ui'

/** Unreviewed transactions grouped by merchant: pick a category once and file all of them, optionally with a rule. */
export default function MerchantTriage({ changed }: { changed: () => void }) {
  const { data, error, reload } = useData(getGroups, 'groups')
  const [pick, setPick] = useState<Record<string, string>>({})
  const [rule, setRule] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const [news, setNews] = useState('')
  const [all, setAll] = useState(false)
  const groups = data ?? []
  const count = groups.reduce((n, g) => n + g.tx_count, 0)

  async function save(name: string) {
    const category = pick[name]
    if (!category) return
    setBusy(name); setProblem(''); setNews('')
    try {
      const r = await bulkAssign({ merchant_clean: name, category, is_fixed_default: false, save_rule: rule })
      await reload(); changed()
      setNews(`${name}: ${r.updated} ${r.updated === 1 ? 'transakcija' : 'transakcij'} v »${category}«${rule ? ', pravilo shranjeno' : ''}.`)
    } catch (e) { setProblem((e as Error).message) } finally { setBusy(null) }
  }

  return <section className="card !p-0 overflow-hidden" aria-labelledby="triage-title">
    <div className="px-6 pt-6 pb-4 flex flex-wrap items-start gap-3">
      <div className="mr-auto">
        <h2 id="triage-title" className="text-[15px] font-medium">Grupirano po trgovcu <span className="num text-text-secondary">{groups.length || ''}</span></h2>
        <p className="text-sm text-text-secondary mt-1">Nerazvrščene transakcije, zbrane po trgovcu. Izberi kategorijo in z enim klikom razvrsti vse.</p>
      </div>
      <label className="flex items-center gap-2 text-sm cursor-pointer" title="Nove transakcije tega trgovca bodo samodejno dobile isto kategorijo">
        <input type="checkbox" checked={rule} onChange={e => setRule(e.target.checked)} />Shrani tudi pravilo za prihodnje</label>
    </div>
    {problem && <p role="alert" className="px-6 pb-3 text-sm text-[#B25000]">{problem}</p>}
    <p role="status" className={news ? 'px-6 pb-3 text-sm text-[#248A3D]' : 'sr-only'}>{news}</p>
    {error || !data ? <div className="px-6 pb-6"><State error={error} retry={reload} /></div> : !groups.length
      ? <p className="px-6 pb-6 text-sm text-text-secondary">Vse je razvrščeno.</p>
      : <ul>
        {(all ? groups : groups.slice(0, 12)).map(g => <li key={g.merchant_clean} className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_100px_210px_124px] items-center gap-x-4 gap-y-2 px-6 py-3 border-t border-border">
          <div className="min-w-0"><div className="truncate" title={g.sample_descriptions.join('\n')}>{g.merchant_clean}</div>
            <div className="num text-xs text-text-secondary mt-0.5">{g.tx_count}× · zadnjič {new Date(g.latest_date + 'T12:00').toLocaleDateString('sl-SI')}</div></div>
          <span className="num text-right text-sm">{g.total_amount > 0 ? '+' : ''}{eur(g.total_amount, 0)}</span>
          <select aria-label={`Kategorija za ${g.merchant_clean}`} className="field col-span-2 md:col-span-1" value={pick[g.merchant_clean] ?? ''} onChange={e => setPick({ ...pick, [g.merchant_clean]: e.target.value })}>
            <option value="" disabled>Izberi kategorijo</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
          <button className="btn col-span-2 md:col-span-1 justify-center" disabled={!pick[g.merchant_clean] || busy !== null} onClick={() => save(g.merchant_clean)}
            title={`Vseh ${g.tx_count} nerazvrščenih transakcij dobi izbrano kategorijo`}>{busy === g.merchant_clean ? 'Shranjujem …' : `Razvrsti ${g.tx_count}`}</button>
        </li>)}
      </ul>}
    {groups.length > 12 && <div className="py-3 text-center border-t border-border"><button className="btn" onClick={() => setAll(!all)}>{all ? 'Pokaži manj' : `Pokaži vseh ${groups.length} (${count} transakcij)`}</button></div>}
  </section>
}
