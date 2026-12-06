import PxSelect from './PxSelect'
import { useState } from 'react'
import { bulkAssign, CATEGORIES, eur, getGroups } from '../lib/api'
import { useData } from '../lib/useData'
import { State } from './ui'
import { catLabel, catOptions, locale, t } from '../lib/i18n'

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
      setNews(t(`${name}: ${r.updated} ${r.updated === 1 ? 'transakcija' : 'transakcij'} v »${category}«${rule ? ', pravilo shranjeno' : ''}.`,
        `${name}: ${r.updated} ${r.updated === 1 ? 'transaction' : 'transactions'} in "${catLabel(category)}"${rule ? ', rule saved' : ''}.`))
    } catch (e) { setProblem((e as Error).message) } finally { setBusy(null) }
  }

  return <section className="card !p-0 overflow-hidden" aria-labelledby="triage-title">
    <div className="px-6 pt-6 pb-4 flex flex-wrap items-start gap-3">
      <div className="mr-auto">
        <h2 id="triage-title" className="text-[15px] font-medium">{t('Grupirano po trgovcu', 'Grouped by merchant')} <span className="num text-text-secondary">{groups.length || ''}</span></h2>
        <p className="text-sm text-text-secondary mt-1">{t('Nerazvrščene transakcije, zbrane po trgovcu. Izberi kategorijo in z enim klikom razvrsti vse.', 'Unsorted transactions, grouped by merchant. Pick a category and sort them all in one click.')}</p>
      </div>
      <label className="flex items-center gap-2 text-sm cursor-pointer" title={t('Nove transakcije tega trgovca bodo samodejno dobile isto kategorijo', 'New transactions from this merchant will get the same category automatically')}>
        <input type="checkbox" checked={rule} onChange={e => setRule(e.target.checked)} />{t('Shrani tudi pravilo za prihodnje', 'Also save a rule for the future')}</label>
    </div>
    {problem && <p role="alert" className="px-6 pb-3 text-sm text-[#FFD23F]">{problem}</p>}
    <p role="status" className={news ? 'px-6 pb-3 text-sm text-[#3DFF7A]' : 'sr-only'}>{news}</p>
    {error || !data ? <div className="px-6 pb-6"><State error={error} retry={reload} /></div> : !groups.length
      ? <p className="px-6 pb-6 text-sm text-text-secondary">{t('Vse je razvrščeno.', 'Everything is sorted.')}</p>
      : <ul>
        {(all ? groups : groups.slice(0, 12)).map(g => <li key={g.merchant_clean} className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_100px_210px_124px] items-center gap-x-4 gap-y-2 px-6 py-3 border-t border-border">
          <div className="min-w-0"><div className="truncate" title={g.sample_descriptions.join('\n')}>{g.merchant_clean}</div>
            <div className="num text-xs text-text-secondary mt-0.5">{g.tx_count}× · {t('zadnjič', 'last')} {new Date(g.latest_date + 'T12:00').toLocaleDateString(locale())}</div></div>
          <span className="num text-right text-sm">{g.total_amount > 0 ? '+' : ''}{eur(g.total_amount, 0)}</span>
          <PxSelect aria-label={t(`Kategorija za ${g.merchant_clean}`, `Category for ${g.merchant_clean}`)} className="col-span-2 md:col-span-1 w-full" placeholder={t('Izberi kategorijo', 'Choose a category')} value={pick[g.merchant_clean] ?? ''} onChange={v => setPick({ ...pick, [g.merchant_clean]: v })} options={catOptions(CATEGORIES)} />
          <button className="btn col-span-2 md:col-span-1 justify-center" disabled={!pick[g.merchant_clean] || busy !== null} onClick={() => save(g.merchant_clean)}
            title={t(`Vseh ${g.tx_count} nerazvrščenih transakcij dobi izbrano kategorijo`, `All ${g.tx_count} unsorted transactions get the chosen category`)}>{busy === g.merchant_clean ? t('Shranjujem …', 'Saving …') : t(`Razvrsti ${g.tx_count}`, `Sort ${g.tx_count}`)}</button>
        </li>)}
      </ul>}
    {groups.length > 12 && <div className="py-3 text-center border-t border-border"><button className="btn" onClick={() => setAll(!all)}>{all ? t('Pokaži manj', 'Show less') : t(`Pokaži vseh ${groups.length} (${count} transakcij)`, `Show all ${groups.length} (${count} transactions)`)}</button></div>}
  </section>
}
